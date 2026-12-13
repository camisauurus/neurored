/**
 * Prueba de carga y estrés de la API (Informe 3, secciones 5.2.4 y 5.4.3; RNF11: p99 < 2 s).
 *
 *   npm run test:carga                      prepara la base de volumen, mide y guarda la evidencia
 *   npm run test:carga -- --duracion 5      escenarios más cortos (por omisión 15 s)
 *   npm run test:carga -- --sin-preparar    reutiliza la base ya preparada
 *   npm run test:carga -- --antes           sin la optimización de la seguridad por filas
 *                                           (migraciones hasta 011), para comparar el antes y el después
 *
 * Usa CARGA_DATABASE_URL o, si no está, TEST_DATABASE_URL: **la base se borra y se vuelve a crear**
 * con la semilla ficticia más 200 casos de volumen (scripts/semilla-volumen.ts). Nunca apuntarla a
 * la base de desarrollo ni a producción. La API corre en un proceso aparte (scripts/carga-servidor.ts)
 * con los límites por IP subidos, porque toda la carga sale de una sola IP.
 *
 * Mide: (1) EXPLAIN ANALYZE de las consultas críticas con la seguridad por filas activa, como la
 * terapeuta de demostración; (2) escenarios de carga de 50 y 100 conexiones; (3) estrés de 200
 * conexiones; (4) un escenario de límite de 400 conexiones, que busca dónde se degrada el servicio y no
 * hace fallar la prueba. Guarda JSON y Markdown en ../evidencias/carga/.
 */
import 'dotenv/config'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import autocannon from 'autocannon'
import pg from 'pg'
import { codigoTotpActual } from '../src/modulos/auth/credenciales.ts'
import { migrar } from './migrar.ts'
import { CLAVE_DEMO, SECRETO_TOTP_DEMO, sembrar } from './semilla.ts'
import { sembrarVolumen, type Volumen } from './semilla-volumen.ts'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const opcion = (n: string) => {
  const i = args.indexOf(n)
  return i >= 0 ? args[i + 1] : undefined
}
const DURACION = Number(opcion('--duracion') ?? 15)
const PREPARAR = !args.includes('--sin-preparar')
const ANTES = args.includes('--antes')
const HASTA_ANTES = '011_sin_borrado.sql'
const PUERTO = Number(opcion('--puerto') ?? 3999)
const BASE = `http://127.0.0.1:${PUERTO}`
const ORIGEN = 'http://localhost:5173'
const META_P99_MS = 2_000

const URL_BD = process.env.CARGA_DATABASE_URL ?? process.env.TEST_DATABASE_URL
if (!URL_BD) throw new Error('Define CARGA_DATABASE_URL o TEST_DATABASE_URL (se borra y se vuelve a crear).')
if (process.env.PRODUCCION === 'true' || process.env.NODE_ENV === 'production') throw new Error('La prueba de carga no corre en producción.')
if (process.env.DATABASE_URL && URL_BD === process.env.DATABASE_URL) {
  throw new Error('La base de carga no puede ser la de desarrollo (DATABASE_URL): se borra entera.')
}

// ---------- Preparación ----------

async function idDe(c: pg.Client, sql: string, p: unknown[] = []): Promise<string> {
  const r = await c.query<{ id: string }>(sql, p)
  if (!r.rowCount) throw new Error(`Sin resultado: ${sql}`)
  return r.rows[0]!.id
}

async function preparar(): Promise<Volumen> {
  console.log('Preparando la base de volumen (migraciones, semilla ficticia y 200 casos)…')
  await migrar(URL_BD!, { reset: true, silencioso: true, ...(ANTES ? { hasta: HASTA_ANTES } : {}) })
  await sembrar(URL_BD!)
  const c = new pg.Client({ connectionString: URL_BD })
  await c.connect()
  const daniela = await idDe(c, "SELECT id FROM usuario WHERE email = 'daniela@neurored.test'")
  await c.end()
  return sembrarVolumen(URL_BD!, daniela)
}

async function contar(): Promise<Volumen> {
  const c = new pg.Client({ connectionString: URL_BD })
  await c.connect()
  try {
    const n = async (sql: string) => Number((await c.query<{ n: string }>(sql)).rows[0]!.n)
    return {
      casos: await n('SELECT count(*) AS n FROM plan_terapeutico'),
      sesiones: await n("SELECT count(*) AS n FROM registro WHERE tipo = 'sesion'"),
      propuestas: await n('SELECT count(*) AS n FROM propuesta'),
    }
  } finally {
    await c.end()
  }
}

// ---------- Consultas con seguridad por filas (EXPLAIN ANALYZE) ----------

interface Consulta {
  id: string
  nombre: string
  sql: string
  ms: number
  filas: number
}

async function medirConsultas(): Promise<Consulta[]> {
  const c = new pg.Client({ connectionString: URL_BD })
  await c.connect()
  try {
    const daniela = await idDe(c, "SELECT id FROM usuario WHERE email = 'daniela@neurored.test'")
    const consultas: Omit<Consulta, 'ms' | 'filas'>[] = [
      { id: 'Q1', nombre: 'Lista de niños y niñas del terapeuta', sql: 'SELECT n.id, n.codigo FROM plan_terapeutico p JOIN nino n ON n.id = p.nino_id ORDER BY n.codigo' },
      { id: 'Q2', nombre: 'Propuestas pendientes', sql: "SELECT pr.id, pr.titulo FROM propuesta pr WHERE pr.estado = 'pendiente' ORDER BY pr.creada_en DESC" },
      { id: 'Q3', nombre: 'Sesiones visibles para el terapeuta', sql: "SELECT r.id, r.fecha FROM registro r WHERE r.tipo = 'sesion' ORDER BY r.fecha DESC" },
      {
        id: 'Q4',
        nombre: 'Búsqueda de texto en los registros con permisos',
        sql: "SELECT r.id FROM registro r WHERE r.busqueda @@ nr_consulta_amplia('regulación pausas') ORDER BY ts_rank(r.busqueda, nr_consulta_amplia('regulación pausas')) DESC LIMIT 20",
      },
    ]
    const out: Consulta[] = []
    for (const q of consultas) {
      // Se calienta la caché y se toma la mediana de 5 ejecuciones, como usuario de la aplicación.
      const tiempos: number[] = []
      let filas = 0
      for (let i = 0; i < 6; i++) {
        await c.query('BEGIN')
        await c.query('SET LOCAL ROLE neurored_app')
        await c.query("SELECT set_config('app.usuario_id', $1, true)", [daniela])
        const r = await c.query<{ 'QUERY PLAN': { 'Execution Time': number; Plan: { 'Actual Rows': number } }[] }>(
          `EXPLAIN (ANALYZE, FORMAT JSON) ${q.sql}`,
        )
        await c.query('ROLLBACK')
        const plan = r.rows[0]!['QUERY PLAN'][0]!
        if (i > 0) tiempos.push(plan['Execution Time'])
        filas = plan.Plan['Actual Rows']
      }
      tiempos.sort((a, b) => a - b)
      out.push({ ...q, ms: Math.round(tiempos[2]! * 100) / 100, filas })
    }
    return out
  } finally {
    await c.end()
  }
}

// ---------- Servidor y sesiones ----------

function iniciarServidor(): Promise<ChildProcess> {
  return new Promise((resolve, reject) => {
    const hijo = spawn(process.execPath, ['--import', 'tsx', path.join(aqui, 'carga-servidor.ts')], {
      env: { ...process.env, CARGA_DATABASE_URL: URL_BD, CARGA_PUERTO: String(PUERTO) },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    const espera = setTimeout(() => reject(new Error('La API de carga no arrancó en 30 s')), 30_000)
    hijo.stdout!.on('data', (d: Buffer) => {
      if (d.toString().includes(`listo ${PUERTO}`)) {
        clearTimeout(espera)
        resolve(hijo)
      }
    })
    hijo.on('exit', (code) => reject(new Error(`La API de carga terminó (código ${code})`)))
  })
}

async function ingresar(email: string): Promise<string> {
  const h = { 'content-type': 'application/json', origin: ORIGEN }
  const r1 = await fetch(`${BASE}/api/auth/ingresar`, { method: 'POST', headers: h, body: JSON.stringify({ email, clave: CLAVE_DEMO }) })
  if (!r1.ok) throw new Error(`Ingreso de ${email}: HTTP ${r1.status}`)
  const b1 = (await r1.json()) as { accessToken?: string; requiere2Pasos?: boolean }
  if (!b1.requiere2Pasos) return b1.accessToken!
  const pre = r1.headers.getSetCookie().find((c) => c.startsWith('nr_2pasos='))!.split(';')[0]!
  const r2 = await fetch(`${BASE}/api/auth/verificar`, {
    method: 'POST',
    headers: { ...h, cookie: pre },
    body: JSON.stringify({ codigo: codigoTotpActual(SECRETO_TOTP_DEMO) }),
  })
  if (!r2.ok) throw new Error(`Segundo paso de ${email}: HTTP ${r2.status}`)
  return ((await r2.json()) as { accessToken: string }).accessToken
}

// ---------- Escenarios ----------

interface Escenario {
  nombre: string
  tipo: 'carga' | 'estrés' | 'límite'
  conexiones: number
  solicitudes: { path: string; token: string }[]
}

interface Resultado {
  nombre: string
  tipo: string
  conexiones: number
  segundos: number
  solicitudes: number
  porSegundo: number
  p50: number
  p90: number
  p99: number
  max: number
  errores: number
  no2xx: number
  exito: number
  cumple: boolean
}

function ejecutar(e: Escenario): Promise<Resultado> {
  return new Promise((resolve, reject) => {
    const reqs = e.solicitudes.map((s) => ({ method: 'GET' as const, path: s.path, headers: { authorization: `Bearer ${s.token}` } }))
    autocannon({ url: BASE, connections: e.conexiones, duration: DURACION, requests: reqs }, (err, r) => {
      if (err) return reject(err)
      const total = r.requests.total
      const fallidas = r.errors + r.timeouts + r.non2xx
      const exito = total + r.errors + r.timeouts === 0 ? 0 : (total - r.non2xx) / (total + r.errors + r.timeouts)
      resolve({
        nombre: e.nombre,
        tipo: e.tipo,
        conexiones: e.conexiones,
        segundos: DURACION,
        solicitudes: total,
        porSegundo: Math.round(r.requests.average),
        p50: r.latency.p50,
        p90: r.latency.p90,
        p99: r.latency.p99,
        max: r.latency.max,
        errores: r.errors + r.timeouts,
        no2xx: r.non2xx,
        exito: Math.round(exito * 1000) / 10,
        // Un escenario sin respuestas no cumple (todas las peticiones quedaron esperando).
        cumple: total > 0 && (e.tipo === 'carga' ? r.latency.p99 < META_P99_MS && fallidas === 0 : exito >= 0.9),
      })
    })
  })
}

// ---------- Informe ----------

function markdown(fecha: string, vol: Volumen, consultas: Consulta[], res: Resultado[]): string {
  const f = (n: number) => n.toLocaleString('es-CL')
  const l: string[] = [
    `# Prueba de carga y estrés de NeuroRed (${fecha}${ANTES ? ', antes de optimizar la seguridad por filas' : ''})`,
    '',
    `Equipo: ${os.cpus()[0]?.model.trim()} (${os.cpus().length} hilos), ${Math.round(os.totalmem() / 2 ** 30)} GB, ${os.platform()} ${os.release()}, Node ${process.version}.`,
    `Base de volumen (datos ficticios): ${f(vol.casos)} casos, ${f(vol.sesiones)} sesiones, ${f(vol.propuestas)} propuestas. API y base en el mismo equipo.`,
    `Meta RNF11: p99 < ${f(META_P99_MS)} ms y 0 errores en carga; ≥ 90 % de éxito en estrés. El escenario de límite solo informa dónde se degrada el servicio. Cada escenario dura ${DURACION} s.`,
    '',
    '## Consultas con seguridad por filas (EXPLAIN ANALYZE, mediana de 5, como la terapeuta)',
    '',
    '| Consulta | Filas | Tiempo (ms) |',
    '|---|---:|---:|',
    ...consultas.map((q) => `| ${q.id} ${q.nombre} | ${f(q.filas)} | ${q.ms.toLocaleString('es-CL')} |`),
    '',
    '## Escenarios',
    '',
    '| Escenario | Tipo | Conex. | Sol./s | p50 (ms) | p90 (ms) | p99 (ms) | Máx. (ms) | Errores | No 2xx | Éxito | Cumple |',
    '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|',
    ...res.map(
      (r) =>
        `| ${r.nombre} | ${r.tipo} | ${r.conexiones} | ${f(r.porSegundo)} | ${r.p50} | ${r.p90} | ${r.p99} | ${r.max} | ${r.errores} | ${r.no2xx} | ${r.exito.toLocaleString('es-CL')} % | ${r.cumple ? 'Sí' : 'No'} |`,
    ),
    '',
    'Generado por `npm run test:carga` (backend/scripts/carga.ts).',
    '',
  ]
  return l.join('\n')
}

// ---------- Principal ----------

const vol = PREPARAR ? await preparar() : await contar()
console.log(`Volumen: ${vol.casos} casos, ${vol.sesiones} sesiones, ${vol.propuestas} propuestas.`)
const consultas = await medirConsultas()
for (const q of consultas) console.log(`${q.id} ${q.nombre}: ${q.ms} ms (${q.filas} filas)`)

const servidor = await iniciarServidor()
try {
  const familia = await ingresar('marcela@neurored.test')
  const terapeuta = await ingresar('daniela@neurored.test')
  const docente = await ingresar('rodrigo@neurored.test')
  const ninos = (await (await fetch(`${BASE}/api/terapeuta/ninos`, { headers: { authorization: `Bearer ${terapeuta}` } })).json()) as {
    nino: { id: string; codigo: string }
  }[]
  const tomas = ninos.find((n) => !n.nino.codigo.startsWith('NR-V'))?.nino.id ?? ninos[0]!.nino.id
  const T = (p: string) => ({ path: `/api/terapeuta${p}`, token: terapeuta })
  const mixto = [
    { path: '/api/familia/inicio', token: familia },
    T('/ninos'),
    T('/pendientes'),
    T(`/ninos/${tomas}/historial`),
    { path: '/api/docente/estudiantes', token: docente },
    { path: '/api/estado', token: familia },
  ]
  const escenarios: Escenario[] = [
    { nombre: 'Inicio de la familia', tipo: 'carga', conexiones: 50, solicitudes: [{ path: '/api/familia/inicio', token: familia }] },
    { nombre: `Lista de ${ninos.length} casos (terapeuta)`, tipo: 'carga', conexiones: 50, solicitudes: [T('/ninos')] },
    { nombre: 'Plan vivo con historial', tipo: 'carga', conexiones: 50, solicitudes: [T(`/ninos/${tomas}/historial`)] },
    { nombre: 'Pendientes del terapeuta', tipo: 'carga', conexiones: 50, solicitudes: [T('/pendientes')] },
    { nombre: 'Mixto (5 perfiles y estado)', tipo: 'carga', conexiones: 100, solicitudes: mixto },
    { nombre: 'Estrés: mixto', tipo: 'estrés', conexiones: 200, solicitudes: mixto },
    { nombre: 'Límite: mixto', tipo: 'límite', conexiones: 400, solicitudes: mixto },
  ]
  const resultados: Resultado[] = []
  for (const e of escenarios) {
    process.stdout.write(`${e.nombre} (${e.conexiones} conex., ${DURACION} s)… `)
    const r = await ejecutar(e)
    resultados.push(r)
    console.log(`${r.porSegundo} sol./s, p99 ${r.p99} ms, errores ${r.errores}, no 2xx ${r.no2xx}, ${r.cumple ? 'cumple' : 'NO cumple'}`)
  }

  const fecha = new Date().toISOString().slice(0, 10) + (ANTES ? '-antes' : '')
  const dir = path.resolve(aqui, '../../evidencias/carga')
  mkdirSync(dir, { recursive: true })
  const datos = { fecha: new Date().toISOString(), antesDeOptimizar: ANTES, duracionS: DURACION, metaP99Ms: META_P99_MS, volumen: vol, consultas, resultados }
  writeFileSync(path.join(dir, `carga-${fecha}.json`), JSON.stringify(datos, null, 2) + '\n')
  writeFileSync(path.join(dir, `carga-${fecha}.md`), markdown(fecha, vol, consultas, resultados))
  console.log(`Evidencia guardada en evidencias/carga/carga-${fecha}.{json,md}`)
  process.exitCode = resultados.every((r) => r.tipo === 'límite' || r.cumple) ? 0 : 1
} finally {
  servidor.kill()
}
