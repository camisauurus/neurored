import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import 'dotenv/config'
import { construirApp } from '../../src/app.ts'
import { comoUsuario, crearPool, type Pool } from '../../src/db.ts'
import { codigoTotpActual } from '../../src/modulos/auth/credenciales.ts'
import { migrar } from '../../scripts/migrar.ts'
import { CLAVE_DEMO, SECRETO_TOTP_DEMO, sembrar, type Semilla } from '../../scripts/semilla.ts'

/**
 * Brechas del Informe 3 cerradas en el código: estado de dependencias (/api/estado), límite de
 * propuestas por usuario (R3), bloqueo de ingreso por red y correo (DEF-07), rol de la aplicación
 * sin DELETE (tabla 12) y resistencia a la caída de conexiones del pool (DEF-08).
 */

const URL = process.env.TEST_DATABASE_URL
const ORIGEN = 'http://localhost:5173'
if (!URL) throw new Error('Define TEST_DATABASE_URL para las pruebas de integración (ver .env.example)')

let pool: Pool
let s: Semilla
const config = { JWT_SECRETO: 'prueba-'.repeat(8), FRONTEND_ORIGEN: ORIGEN, PRODUCCION: false }
const apps: ReturnType<typeof construirApp>[] = []

function nuevaApp(opciones: Parameters<typeof construirApp>[2] = {}) {
  const app = construirApp(config, pool, { limiteAuthPorMinuto: 10_000, ...opciones })
  apps.push(app)
  return app
}

beforeAll(async () => {
  await migrar(URL, { reset: true, silencioso: true })
  s = await sembrar(URL)
  pool = crearPool(URL)
}, 60_000)

afterAll(async () => {
  for (const a of apps) await a.close()
  await pool?.end()
})

type App = ReturnType<typeof construirApp>
const post = (app: App, url: string, payload?: object, headers: Record<string, string> = {}, ip = '10.0.0.1') =>
  app.inject({ method: 'POST', url, payload, headers: { origin: ORIGEN, ...headers }, remoteAddress: ip })

async function tokenDe(app: App, email: string): Promise<string> {
  const r1 = await post(app, '/api/auth/ingresar', { email, clave: CLAVE_DEMO })
  expect(r1.statusCode, r1.body).toBe(200)
  if (!r1.json().requiere2Pasos) return r1.json().accessToken
  const pre = r1.cookies.find((c) => c.name === 'nr_2pasos')!.value
  const r2 = await post(app, '/api/auth/verificar', { codigo: codigoTotpActual(SECRETO_TOTP_DEMO) }, { cookie: `nr_2pasos=${pre}` })
  expect(r2.statusCode, r2.body).toBe(200)
  return r2.json().accessToken
}

describe('/api/estado', () => {
  it('informa la base y los agentes simulados', async () => {
    const r = await nuevaApp().inject({ method: 'GET', url: '/api/estado' })
    expect(r.statusCode).toBe(200)
    expect(r.json()).toMatchObject({ estado: 'ok', db: 'ok', agentes: 'simulados', ms: expect.any(Number) })
  })

  it('responde 503 si el servicio de agentes no responde', async () => {
    const r = await nuevaApp({ sondaAgentes: async () => false }).inject({ method: 'GET', url: '/api/estado' })
    expect(r.statusCode).toBe(503)
    expect(r.json()).toMatchObject({ estado: 'degradado', db: 'ok', agentes: 'error' })
  })

  it('responde 503 si la base no responde, sin caerse', async () => {
    const caida = crearPool('postgres://nadie:nada@127.0.0.1:1/inexistente', () => {})
    const app = construirApp(config, caida, {})
    apps.push(app)
    const r = await app.inject({ method: 'GET', url: '/api/estado' })
    expect(r.statusCode).toBe(503)
    expect(r.json()).toMatchObject({ estado: 'degradado', db: 'error' })
    await caida.end()
  })
})

describe('DEF-08: conexión cortada por la base', () => {
  it('el pool sigue atendiendo cuando la base termina una conexión inactiva', async () => {
    const errores: string[] = []
    const p = crearPool(URL!, (e) => errores.push(e.message))
    try {
      const c = await p.connect()
      const { rows } = await c.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
      c.release()
      await pool.query('SELECT pg_terminate_backend($1)', [rows[0]!.pid])
      await new Promise((r) => setTimeout(r, 200))
      expect(errores.length).toBe(1)
      expect((await p.query<{ n: number }>('SELECT 1 AS n')).rows[0]!.n).toBe(1)
    } finally {
      await p.end()
    }
  })
})

describe('R3: límite de propuestas del Analista por usuario', () => {
  it('rechaza con 429 sobre el límite; una petición inválida no gasta cupo', async () => {
    const app = nuevaApp({ limitePropuestasPorMinuto: 2 })
    const auth = { authorization: `Bearer ${await tokenDe(app, 'daniela@neurored.test')}` }
    const url = `/api/terapeuta/ninos/${s.ninos.n1}/propuestas`
    const cuerpo = { pregunta: '¿Cómo apoyar la anticipación de cambios?', fuentes: ['sesion'] }
    expect((await post(app, url, { pregunta: '', fuentes: ['sesion'] }, auth)).statusCode).toBe(400)
    expect((await post(app, url, cuerpo, auth)).statusCode).toBe(201)
    expect((await post(app, url, cuerpo, auth)).statusCode).toBe(201)
    const r = await post(app, url, cuerpo, auth)
    expect(r.statusCode).toBe(429)
    expect(r.json()).toMatchObject({ error: 'demasiadas_solicitudes', detalle: { reintentarEnS: expect.any(Number) } })
  })
})

describe('DEF-07: bloqueo de ingreso por red y correo', () => {
  it('5 fallos desde una red bloquean esa red, pero el dueño entra desde otra', async () => {
    const app = nuevaApp()
    const email = 'marcela@neurored.test'
    for (let i = 0; i < 5; i++) await post(app, '/api/auth/ingresar', { email, clave: 'clave equivocada' }, {}, '203.0.113.7')
    expect((await post(app, '/api/auth/ingresar', { email, clave: CLAVE_DEMO }, {}, '203.0.113.7')).statusCode).toBe(423)
    const otraRed = await post(app, '/api/auth/ingresar', { email, clave: CLAVE_DEMO }, {}, '198.51.100.4')
    expect(otraRed.statusCode, otraRed.body).toBe(200)
  })

  it('20 fallos repartidos entre redes bloquean el correo en todas', async () => {
    const app = nuevaApp()
    const email = 'rodrigo@neurored.test'
    for (let i = 0; i < 20; i++) await post(app, '/api/auth/ingresar', { email, clave: 'clave equivocada' }, {}, `192.0.2.${i + 1}`)
    expect((await post(app, '/api/auth/ingresar', { email, clave: CLAVE_DEMO }, {}, '198.51.100.9')).statusCode).toBe(423)
  })
})

describe('Tabla 12: el rol de la aplicación no borra', () => {
  it('DELETE sobre datos clínicos y de permisos se niega aunque la política lo permitiera', async () => {
    for (const tabla of ['registro', 'plan_terapeutico', 'vinculo', 'consentimiento', 'propuesta']) {
      await expect(comoUsuario(pool, s.usuarios['terapeuta-daniela']!, (c) => c.query(`DELETE FROM ${tabla}`))).rejects.toThrow(/permission denied/)
    }
  })
})

describe('Tabla 13: la seguridad por filas optimizada aplica la misma regla de acceso', () => {
  it('para cada usuario, los conjuntos visibles coinciden con las funciones por fila de 002', async () => {
    // Un consentimiento vencido, para que la regla tenga más casos negativos.
    await pool.query(
      `UPDATE consentimiento SET vigente_hasta = current_date - 1
       WHERE id = (SELECT id FROM consentimiento WHERE otorgado_en IS NOT NULL AND revocado_en IS NULL ORDER BY id LIMIT 1)`,
    )
    const usuarios = Object.values(s.usuarios)
    expect(usuarios.length).toBeGreaterThan(4)
    // Se compara como dueño de las tablas (sin SET ROLE, así RLS no filtra la referencia) y con el
    // usuario en sesión: solo se contrastan las dos formas de calcular la regla.
    const c = await pool.connect()
    try {
      for (const u of usuarios) {
        await c.query('BEGIN')
        await c.query("SELECT set_config('app.usuario_id', $1, true)", [u])
        const r = await c.query<{ diferencias: number; vinculados: number; planes: number; tareas: number }>(`
          SELECT
            (SELECT count(*) FROM (
               (SELECT id FROM nino WHERE nr_puede_ver_nino(id) EXCEPT SELECT nr_ninos_visibles())
               UNION ALL (SELECT nr_ninos_visibles() EXCEPT SELECT id FROM nino WHERE nr_puede_ver_nino(id))
             ) d)::int AS diferencias,
            (SELECT count(*) FROM (
               (SELECT id FROM nino WHERE nr_vinculado(id) EXCEPT SELECT nr_ninos_vinculados())
               UNION ALL (SELECT nr_ninos_vinculados() EXCEPT SELECT id FROM nino WHERE nr_vinculado(id))
             ) d)::int AS vinculados,
            (SELECT count(*) FROM (
               (SELECT p FROM nr_planes_visibles() p EXCEPT SELECT id FROM plan_terapeutico WHERE nr_puede_ver_plan(id))
               UNION ALL (SELECT id FROM plan_terapeutico WHERE nr_puede_ver_plan(id) EXCEPT SELECT p FROM nr_planes_visibles() p)
             ) d)::int AS planes,
            (SELECT count(*) FROM (
               (SELECT t FROM nr_tareas_visibles() t EXCEPT SELECT id FROM tarea_hogar WHERE nr_puede_ver_tarea(id))
               UNION ALL (SELECT id FROM tarea_hogar WHERE nr_puede_ver_tarea(id) EXCEPT SELECT t FROM nr_tareas_visibles() t)
             ) d)::int AS tareas`)
        await c.query('ROLLBACK')
        expect(r.rows[0], `usuario ${u}`).toEqual({ diferencias: 0, vinculados: 0, planes: 0, tareas: 0 })
      }
    } finally {
      c.release()
    }
  })

  it('las políticas de lectura usan el conjunto calculado una vez, no la función por fila', async () => {
    const r = await pool.query<{ tablename: string; qual: string }>(
      `SELECT tablename, qual FROM pg_policies WHERE policyname IN ('propuesta_acceso', 'registro_acceso', 'nino_acceso', 'plan_terapeutico_acceso')`,
    )
    expect(r.rows).toHaveLength(4)
    for (const p of r.rows) expect(p.qual, p.tablename).toMatch(/nr_(planes_visibles|ninos_visibles|ninos_vinculados)\(\)/)
  })
})
