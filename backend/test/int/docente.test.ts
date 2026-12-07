import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import 'dotenv/config'
import { construirApp } from '../../src/app.ts'
import { comoUsuario, crearPool, type Pool } from '../../src/db.ts'
import { codigoTotpActual } from '../../src/modulos/auth/credenciales.ts'
import { migrar } from '../../scripts/migrar.ts'
import { CLAVE_DEMO, SECRETO_TOTP_DEMO, sembrar, type Semilla } from '../../scripts/semilla.ts'

/**
 * Docente (D01–D08) y orientación para el aula de la terapeuta (C16) contra PostgreSQL, incluida la
 * barrera de la base: el docente no lee sesiones, propuestas ni consentimientos ajenos aunque el
 * servicio se equivocara.
 */

const URL = process.env.TEST_DATABASE_URL
const ORIGEN = 'http://localhost:5173'
if (!URL) throw new Error('Define TEST_DATABASE_URL para las pruebas de integración (ver .env.example)')

let pool: Pool
let app: ReturnType<typeof construirApp>
let s: Semilla
const tokens: Record<string, string> = {}

async function ingresar(email: string): Promise<string> {
  const r1 = await app.inject({ method: 'POST', url: '/api/auth/ingresar', payload: { email, clave: CLAVE_DEMO }, headers: { origin: ORIGEN } })
  expect(r1.statusCode, r1.body).toBe(200)
  if (!r1.json().requiere2Pasos) return r1.json().accessToken
  const pre = r1.cookies.find((c) => c.name === 'nr_2pasos')!.value
  const r2 = await app.inject({
    method: 'POST',
    url: '/api/auth/verificar',
    payload: { codigo: codigoTotpActual(SECRETO_TOTP_DEMO) },
    headers: { origin: ORIGEN, cookie: `nr_2pasos=${pre}` },
  })
  expect(r2.statusCode, r2.body).toBe(200)
  return r2.json().accessToken
}

beforeAll(async () => {
  await migrar(URL, { reset: true, silencioso: true })
  s = await sembrar(URL)
  pool = crearPool(URL)
  app = construirApp({ JWT_SECRETO: 'prueba-'.repeat(8), FRONTEND_ORIGEN: ORIGEN, PRODUCCION: false }, pool, { limiteAuthPorMinuto: 10_000 })
  for (const [k, email] of Object.entries({ rodrigo: 'rodrigo@neurored.test', daniela: 'daniela@neurored.test', paula: 'paula@neurored.test' })) {
    tokens[k] = await ingresar(email)
  }
}, 60_000)

afterAll(async () => {
  await app?.close()
  await pool?.end()
})

const get = (quien: string, url: string) => app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${tokens[quien]}` } })
const post = (quien: string, url: string, payload?: object) =>
  app.inject({ method: 'POST', url, payload, headers: { authorization: `Bearer ${tokens[quien]}`, origin: ORIGEN } })

const D = '/api/docente'
const filaDe = async (ninoId: string) =>
  (await get('rodrigo', `${D}/estudiantes`)).json().filas.find((f: { nino: { id: string } }) => f.nino.id === ninoId)
const T = '/api/terapeuta'
const observacion = { participacion: 'media', apoyos: ['Pausa activa', 'Pausa activa'], comoSeRegulo: 'Se calmó tras la pausa y participó en la lectura.', comentario: 'Funcionó mejor en la mañana.' }

describe('docente', () => {
  it('lista sus estudiantes: primero con acceso y orientación nueva; con la autorización vencida, solo el nombre', async () => {
    const r = await get('rodrigo', `${D}/estudiantes`)
    expect(r.statusCode, r.body).toBe(200)
    const { docente, filas } = r.json()
    expect(docente).toMatchObject({ rol: 'docente', nombreCorto: 'Prof. Rodrigo A.' })
    expect(filas).toEqual([
      { nino: { id: s.ninos.n1, inicial: 'T.', codigo: 'NR-0142', curso: '3° básico' }, acceso: true, orientacion: { id: s.terapeuta['oa-vigente'], titulo: 'Pausa breve de movimiento' }, nueva: true },
      { nino: expect.objectContaining({ id: s.ninos.n4 }), acceso: true, nueva: false },
      { nino: expect.objectContaining({ id: s.ninos.n5 }), acceso: false, sinAccesoDesde: '2026-11-20', motivo: 'vencido', nueva: false },
    ])
  })

  it('abrir la orientación la marca como vista y no muestra nada clínico', async () => {
    const r = await get('rodrigo', `${D}/estudiantes/${s.ninos.n1}`)
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json()).toEqual({
      acceso: true,
      nino: expect.objectContaining({ id: s.ninos.n1 }),
      autorizadoHasta: '2027-06-30',
      orientacion: expect.objectContaining({ titulo: 'Pausa breve de movimiento', duracionMin: 1, aprobadaPor: 'Daniela M.', aprobadaEn: expect.any(String) }),
    })
    expect((await filaDe(s.ninos.n1!)).nueva).toBe(false)
  })

  it('con la autorización vencida ve el aviso, no la información, y no puede registrar', async () => {
    expect((await get('rodrigo', `${D}/estudiantes/${s.ninos.n5}`)).json()).toEqual({
      acceso: false,
      nino: expect.objectContaining({ id: s.ninos.n5 }),
      motivo: 'vencido',
      desde: '2026-11-20',
    })
    expect((await post('rodrigo', `${D}/estudiantes/${s.ninos.n5}/observaciones`, observacion)).statusCode).toBe(403)
  })

  it('sin vínculo responde "sin permiso" y queda en auditoría', async () => {
    const r = await get('rodrigo', `${D}/estudiantes/${s.ninos.n2}`)
    expect(r.statusCode).toBe(403)
    const a = await pool.query("SELECT 1 FROM auditoria WHERE actor_id = $1 AND accion = 'acceso.denegado' AND recurso = $2", [s.usuarios['docente-rodrigo'], `nino:${s.ninos.n2}`])
    expect(a.rowCount).toBe(1)
  })

  it('la observación llega al plan y a la terapeuta responsable', async () => {
    const r = await post('rodrigo', `${D}/estudiantes/${s.ninos.n1}/observaciones`, observacion)
    expect(r.statusCode, r.body).toBe(201)
    expect(r.json()).toEqual({ id: expect.any(String), terapeuta: 'Daniela M.' })
    const fila = await pool.query('SELECT tipo, titulo, contenido, visto_por_terapeuta FROM registro WHERE id = $1', [r.json().id])
    expect(fila.rows[0]).toEqual({
      tipo: 'observacion_escolar',
      titulo: 'Participación media',
      contenido: { participacion: 'media', apoyos: ['Pausa activa'], comentario: 'Funcionó mejor en la mañana.', orientacionId: s.terapeuta['oa-vigente'] },
      visto_por_terapeuta: false,
    })
    const mias = (await get('rodrigo', `${D}/observaciones`)).json()
    expect(mias[0]).toMatchObject({ id: r.json().id, ninoId: s.ninos.n1, inicial: 'T.', titulo: 'Participación media' })
    expect(mias).toHaveLength(4) // las tres de la semilla y la nueva
    // La terapeuta la ve en su línea de tiempo.
    const reg = (await get('daniela', `${T}/ninos/${s.ninos.n1}/registros`)).json()
    expect(JSON.stringify(reg)).toContain('Se calmó tras la pausa')
  })

  it('valida la observación', async () => {
    const url = `${D}/estudiantes/${s.ninos.n1}/observaciones`
    expect((await post('rodrigo', url, { ...observacion, apoyos: ['Inventado'] })).statusCode).toBe(400)
    expect((await post('rodrigo', url, { ...observacion, participacion: 'excelente' })).statusCode).toBe(400)
    expect((await post('rodrigo', url, { ...observacion, comoSeRegulo: ' ' })).statusCode).toBe(400)
    expect((await post('rodrigo', url, { ...observacion, comoSeRegulo: 'x'.repeat(501) })).statusCode).toBe(400)
  })

  it('preferencias de notificación', async () => {
    expect((await get('rodrigo', `${D}/cuenta`)).json().notificaciones).toEqual({ orientaciones: true })
    expect((await post('rodrigo', `${D}/notificaciones`, { orientaciones: false })).statusCode).toBe(204)
    expect((await get('rodrigo', `${D}/cuenta`)).json()).toMatchObject({ usuario: { email: 'rodrigo@neurored.test' }, notificaciones: { orientaciones: false } })
  })

  it('otros roles no usan las rutas del docente', async () => {
    expect((await get('daniela', `${D}/estudiantes`)).statusCode).toBe(403)
    expect((await get('rodrigo', `${T}/ninos`)).statusCode).toBe(403)
  })
})

describe('barrera de la base para el docente', () => {
  const comoRodrigo = <T>(sql: string, params: unknown[] = []) =>
    comoUsuario(pool, s.usuarios['docente-rodrigo']!, async (c) => (await c.query<T & object>(sql, params)).rows)

  it('solo lee sus observaciones del aula, nunca sesiones ni propuestas', async () => {
    const regs = await comoRodrigo<{ tipo: string; autor_id: string }>('SELECT tipo, autor_id FROM registro')
    expect(regs.length).toBeGreaterThan(0)
    expect(regs.every((r) => r.tipo === 'observacion_escolar' && r.autor_id === s.usuarios['docente-rodrigo'])).toBe(true)
    // La misma consulta para la terapeuta sí trae sesiones: la barrera es del docente.
    const deDaniela = await comoUsuario(pool, s.usuarios['terapeuta-daniela']!, async (c) =>
      (await c.query("SELECT 1 FROM registro WHERE tipo = 'sesion'")).rowCount,
    )
    expect(deDaniela).toBeGreaterThan(0)
    for (const t of ['propuesta', 'traduccion', 'estrategia', 'objetivo', 'alerta', 'tarea_hogar', 'registro_hogar', 'evento_ficha']) {
      expect(await comoRodrigo(`SELECT 1 FROM ${t}`), t).toEqual([])
    }
  })

  it('no ve consentimientos ni vínculos ajenos, ni puede escribir una sesión', async () => {
    const cs = await comoRodrigo<{ usuario_id: string }>('SELECT usuario_id FROM consentimiento')
    expect(new Set(cs.map((c) => c.usuario_id))).toEqual(new Set([s.usuarios['docente-rodrigo']]))
    const vs = await comoRodrigo<{ usuario_id: string }>('SELECT usuario_id FROM vinculo')
    expect(new Set(vs.map((v) => v.usuario_id))).toEqual(new Set([s.usuarios['docente-rodrigo']]))
    await expect(
      comoUsuario(pool, s.usuarios['docente-rodrigo']!, (c) =>
        c.query(
          "INSERT INTO registro (plan_id, tipo, autor_id, titulo, detalle) SELECT id, 'sesion', $1, 'x', 'x' FROM plan_terapeutico WHERE nino_id = $2",
          [s.usuarios['docente-rodrigo'], s.ninos.n1],
        ),
      ),
    ).rejects.toThrow(/row-level security/)
  })
})

describe('orientación para el aula (C16)', () => {
  let id: string

  beforeAll(async () => {
    const r = await pool.query<{ id: string }>(
      `INSERT INTO orientacion_aula (plan_id, docente_id, titulo, descripcion, que_observar)
       SELECT id, $1, 'Anticipar los cambios de actividad', 'Antes de cambiar de actividad, avisar con una imagen. Repetir si hace falta.', 'Si le cuesta menos el cambio. Anotar el día.'
       FROM plan_terapeutico WHERE nino_id = $2 RETURNING id`,
      [s.usuarios['docente-rodrigo'], s.ninos.n1],
    )
    id = r.rows[0]!.id
  })

  it('el docente no la ve mientras está pendiente', async () => {
    expect((await filaDe(s.ninos.n1!)).orientacion.titulo).toBe('Pausa breve de movimiento')
    expect((await pool.query('SELECT 1 FROM orientacion_aula')).rowCount).toBe(2)
  })

  it('la terapeuta la revisa, pide otra versión, la edita y la aprueba', async () => {
    const r = await get('daniela', `${T}/orientaciones/${id}`)
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json()).toMatchObject({ orientacion: { estado: 'pendiente', version: 1, ninoId: s.ninos.n1 }, docente: 'Prof. Rodrigo A.', nino: { id: s.ninos.n1 } })
    expect((await get('paula', `${T}/orientaciones/${id}`)).statusCode).toBe(403)

    expect((await post('daniela', `${T}/orientaciones/${id}/otra-version`)).statusCode).toBe(204)
    expect((await get('daniela', `${T}/orientaciones/${id}`)).json().orientacion).toMatchObject({
      version: 2,
      descripcion: 'Antes de cambiar de actividad, avisar con una imagen.',
      queObservar: 'Si le cuesta menos el cambio.',
    })
    const texto = { titulo: 'Anticipar los cambios', descripcion: 'Avisar con una imagen lo que viene.', queObservar: 'Si le cuesta menos.' }
    expect((await post('daniela', `${T}/orientaciones/${id}/editar`, { ...texto, titulo: '' })).statusCode).toBe(400)
    expect((await post('daniela', `${T}/orientaciones/${id}/editar`, texto)).statusCode).toBe(204)
    expect((await post('daniela', `${T}/orientaciones/${id}/aprobar`)).statusCode).toBe(204)
    expect((await post('daniela', `${T}/orientaciones/${id}/aprobar`)).statusCode).toBe(409)
    expect((await post('daniela', `${T}/orientaciones/${id}/editar`, texto)).statusCode).toBe(409)
  })

  it('aprobada, pasa a ser la vigente del docente y aparece como nueva', async () => {
    const fila = (await get('rodrigo', `${D}/estudiantes`)).json().filas[0] // la nueva va primero
    expect(fila).toMatchObject({ nino: { id: s.ninos.n1 }, orientacion: { id, titulo: 'Anticipar los cambios' }, nueva: true })
    const det = (await get('rodrigo', `${D}/estudiantes/${s.ninos.n1}`)).json()
    expect(det.orientacion).toMatchObject({ id, descripcion: 'Avisar con una imagen lo que viene.', aprobadaPor: 'Daniela M.' })
    const hist = (await get('daniela', `${T}/ninos/${s.ninos.n1}/historial`)).json()
    expect(JSON.stringify(hist)).toContain('Aprobó la orientación para el aula')
  })
})
