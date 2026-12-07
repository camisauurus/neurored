import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import 'dotenv/config'
import { construirApp } from '../../src/app.ts'
import { crearPool, type Pool } from '../../src/db.ts'
import { codigoTotpActual } from '../../src/modulos/auth/credenciales.ts'
import { hoyLocal } from '../../src/modulos/auth/usuarios.ts'
import { migrar } from '../../scripts/migrar.ts'
import { CLAVE_DEMO, SECRETO_TOTP_DEMO, sembrar, type Semilla } from '../../scripts/semilla.ts'

/**
 * HU01–HU03 de la terapeuta contra PostgreSQL: ficha y plan vivo, registro de sesión, ciclo
 * propuesta → traducción → tarea para la casa, alertas, y las denegaciones de acceso cruzado.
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
  for (const [k, email] of Object.entries({ daniela: 'daniela@neurored.test', paula: 'paula@neurored.test', rodrigo: 'rodrigo@neurored.test', marcela: 'marcela@neurored.test' })) {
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

const T = '/api/terapeuta'

describe('consultas de la terapeuta', () => {
  it('lista solo los niños y niñas con vínculo y consentimiento vigentes', async () => {
    const r = await get('daniela', `${T}/ninos`)
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json().map((x: { nino: { codigo: string } }) => x.nino.codigo).sort()).toEqual(['NR-0103', 'NR-0142', 'NR-0158'])
    // Paula tiene vínculo con T. pero la familia no le dio consentimiento: no ve ninguno.
    expect((await get('paula', `${T}/ninos`)).json()).toEqual([])
  })

  it('pendientes reúne la alerta urgente, la propuesta y los registros del hogar', async () => {
    const r = await get('daniela', `${T}/pendientes`)
    expect(r.statusCode, r.body).toBe(200)
    const b = r.json()
    expect(b.terapeuta).toBe('T.O. Daniela M.')
    expect(b.contadores).toMatchObject({ propuestas: 1, alertas: 1, registros: 2 })
    expect(b.porRevisar[0]).toMatchObject({ tipo: 'alerta', urgente: true })
  })

  it('ficha, registros e historial; abrir los registros los marca como vistos', async () => {
    const n1 = s.ninos.n1!
    const ficha = await get('daniela', `${T}/ninos/${n1}/ficha`)
    expect(ficha.statusCode, ficha.body).toBe(200)
    expect(ficha.json()).toMatchObject({ nino: { codigo: 'NR-0142' }, hogar: { limite: expect.any(Number) } })
    expect(ficha.json().estrategias.every((e: { activa: boolean }) => e.activa)).toBe(true)

    const reg = await get('daniela', `${T}/ninos/${n1}/registros`)
    expect(reg.json().items.length).toBeGreaterThan(3)
    // Una indicación de salud sin revisar no se muestra a la familia; el texto lo aclara.
    expect(reg.json().items.find((i: { id: string }) => i.id === s.terapeuta['sal-1'])).toMatchObject({ tipo: 'salud' })
    expect((await get('daniela', `${T}/pendientes`)).json().contadores.registros).toBe(0)

    const hist = await get('daniela', `${T}/ninos/${n1}/historial`)
    expect(hist.json().eventos.length).toBeGreaterThanOrEqual(3)
  })

  it('el máximo semanal acepta de 1 a 3 y queda en el historial', async () => {
    const n1 = s.ninos.n1!
    expect((await post('daniela', `${T}/ninos/${n1}/limite`, { limite: 4 })).json().error).toBe('datos_invalidos')
    expect((await post('daniela', `${T}/ninos/${n1}/limite`, { limite: 3 })).statusCode).toBe(204)
    expect((await get('daniela', `${T}/ninos/${n1}/ficha`)).json().hogar.limite).toBe(3)
    expect((await get('daniela', `${T}/ninos/${n1}/historial`)).json().eventos[0]).toMatchObject({ accion: 'Cambió el máximo semanal de tareas' })
  })
})

describe('registrar sesión', () => {
  it('registra una sesión de una disciplina del equipo y la deja en la línea de tiempo', async () => {
    const n1 = s.ninos.n1!
    const r = await post('daniela', `${T}/ninos/${n1}/sesiones`, {
      fecha: hoyLocal(),
      disciplina: 'terapia_ocupacional',
      estrategiaId: s.terapeuta['e-pausas'],
      respuesta: 'Se mantuvo 12 minutos en la mesa después de la pausa. Buen ánimo.',
      recomendacionCasa: 'Repetir la pausa antes de las tareas.',
    })
    expect(r.statusCode, r.body).toBe(201)
    expect(r.json()).toMatchObject({ tipo: 'sesion', estrategiaId: s.terapeuta['e-pausas'], recomendacionCasa: 'Repetir la pausa antes de las tareas.' })
    const items = (await get('daniela', `${T}/ninos/${n1}/registros`)).json().items
    expect(items.some((i: { id: string }) => i.id === r.json().id)).toBe(true)
  })

  it('rechaza una disciplina fuera del equipo y una estrategia de otro plan no se enlaza', async () => {
    const n1 = s.ninos.n1!
    const fuera = await post('daniela', `${T}/ninos/${n1}/sesiones`, { fecha: hoyLocal(), disciplina: 'equinoterapia', respuesta: 'Texto.' })
    expect(fuera.json()).toMatchObject({ error: 'datos_invalidos', detalle: { motivo: 'disciplina_fuera_del_equipo' } })
    const ajena = await post('daniela', `${T}/ninos/${n1}/sesiones`, {
      fecha: hoyLocal(),
      disciplina: 'terapia_ocupacional',
      estrategiaId: s.terapeuta['e-m-vestirse'],
      respuesta: 'Texto.',
    })
    expect(ajena.statusCode).toBe(201)
    expect(ajena.json().estrategiaId).toBeUndefined()
  })
})

describe('ciclo propuesta → traducción → tarea para la casa', () => {
  it('el Analista propone citando solo registros autorizados; aprobar crea la traducción y la orientación del aula', async () => {
    const n1 = s.ninos.n1!
    const fuentes = await get('daniela', `${T}/ninos/${n1}/fuentes`)
    expect(fuentes.json().conteo.sesion).toBeGreaterThan(0)

    const p = await post('daniela', `${T}/ninos/${n1}/propuestas`, { pregunta: '¿Cómo apoyar la anticipación de cambios?', fuentes: ['sesion', 'hogar', 'escuela'] })
    expect(p.statusCode, p.body).toBe(201)
    const propuesta = p.json()
    expect(propuesta).toMatchObject({ estado: 'pendiente', ninoId: n1 })
    expect(propuesta.fuentes.length).toBeGreaterThan(0)
    // Hay docente con permiso vigente para T.: la propuesta trae la versión para el aula.
    expect(propuesta.aula).toBeDefined()

    const ap = await post('daniela', `${T}/propuestas/${propuesta.id}/aprobar`)
    expect(ap.statusCode, ap.body).toBe(200)
    const traduccionId = ap.json().traduccionId as string

    // Ya decidida: un segundo intento (aprobar o rechazar) responde 409.
    expect((await post('daniela', `${T}/propuestas/${propuesta.id}/aprobar`)).statusCode).toBe(409)
    expect((await post('daniela', `${T}/propuestas/${propuesta.id}/rechazar`, { motivo: 'otro' })).json().error).toBe('ya_decidida')
    // La base también lo impide aunque el servicio fallara.
    await expect(pool.query("UPDATE propuesta SET estado = 'rechazada' WHERE id = $1", [propuesta.id])).rejects.toThrow()

    const t = await get('daniela', `${T}/traducciones/${traduccionId}`)
    expect(t.json()).toMatchObject({ traduccion: { estado: 'pendiente', propuestaId: propuesta.id }, familia: 'Marcela' })

    expect((await post('daniela', `${T}/traducciones/${traduccionId}/otra-version`)).statusCode).toBe(204)
    expect((await get('daniela', `${T}/traducciones/${traduccionId}`)).json().traduccion.version).toBe(2)
    const texto = { resumen: 'Resumen claro.', loQueVimos: 'Lo que vimos.', loQueVamosAProbar: 'Lo que vamos a probar.', comoAyudarEnCasa: 'Cómo ayudar.' }
    expect((await post('daniela', `${T}/traducciones/${traduccionId}/editar`, texto)).statusCode).toBe(204)

    const pub = await post('daniela', `${T}/traducciones/${traduccionId}/aprobar`)
    expect(pub.statusCode, pub.body).toBe(200)
    expect(pub.json()).toMatchObject({ familia: 'Marcela', aprobadaPor: 'Daniela M.' })
    expect(pub.json().orientacionId).toEqual(expect.any(String))

    const final = (await get('daniela', `${T}/traducciones/${traduccionId}`)).json().traduccion
    expect(final).toMatchObject({ estado: 'aprobada', editadaPorTerapeuta: true, resumen: 'Resumen claro.' })
    const tarea = await pool.query('SELECT aprobada_por FROM tarea_hogar WHERE id = $1', [final.tareaId])
    expect(tarea.rows[0]).toEqual({ aprobada_por: s.usuarios['terapeuta-daniela'] })
    expect((await post('daniela', `${T}/traducciones/${traduccionId}/editar`, texto)).statusCode).toBe(409)
  })

  it('rechazar guarda el motivo y no cambia el plan', async () => {
    const pend = (await get('daniela', `${T}/pendientes`)).json().porRevisar.find((x: { tipo: string }) => x.tipo === 'propuesta')
    const r = await post('daniela', `${T}/propuestas/${pend.id}/rechazar`, { motivo: 'faltan_datos', comentario: 'Falta la semana completa.' })
    expect(r.statusCode, r.body).toBe(204)
    expect((await get('daniela', `${T}/propuestas/${pend.id}`)).json().propuesta).toMatchObject({ estado: 'rechazada', motivoRechazo: 'faltan_datos' })
    expect((await post('daniela', `${T}/propuestas/${pend.id}/rechazar`, { motivo: 'inventado' })).statusCode).toBe(400)
  })

  it('valida la pregunta y las fuentes', async () => {
    const n1 = s.ninos.n1!
    expect((await post('daniela', `${T}/ninos/${n1}/propuestas`, { pregunta: '', fuentes: ['sesion'] })).statusCode).toBe(400)
    expect((await post('daniela', `${T}/ninos/${n1}/propuestas`, { pregunta: '¿Algo?', fuentes: [] })).statusCode).toBe(400)
    expect((await post('daniela', `${T}/ninos/${n1}/propuestas`, { pregunta: '¿Algo?', fuentes: ['diagnostico'] })).statusCode).toBe(400)
  })
})

describe('alertas', () => {
  it('publicar un conflicto lo deja visible para la familia y cierra la alerta', async () => {
    const lista = (await get('daniela', `${T}/alertas`)).json()
    const alerta = lista.abiertas[0]
    expect(alerta).toMatchObject({ origen: 'conflicto', urgente: true })
    const detalle = (await get('daniela', `${T}/alertas/${alerta.id}`)).json()
    expect(detalle.contacto).toMatchObject({ nombre: 'Dra. Soto' })

    expect((await post('daniela', `${T}/alertas/${alerta.id}/resolver`, { accion: 'borrar' })).statusCode).toBe(400)
    expect((await post('daniela', `${T}/alertas/${alerta.id}/resolver`, { accion: 'publicar' })).statusCode).toBe(204)
    const visible = await pool.query('SELECT visible_familia FROM registro WHERE id = $1', [s.terapeuta['sal-1']])
    expect(visible.rows[0]).toEqual({ visible_familia: true })
    expect((await get('daniela', `${T}/alertas`)).json().revisadas[0]).toMatchObject({ id: alerta.id, revisada: true })
  })
})

describe('acceso cruzado (PS-01)', () => {
  async function denegaciones(usuario: string): Promise<number> {
    const r = await pool.query("SELECT count(*)::int AS n FROM auditoria WHERE actor_id = $1 AND accion = 'acceso.denegado'", [s.usuarios[usuario]])
    return r.rows[0].n
  }

  it('una terapeuta sin consentimiento no ve la ficha ni puede pedir propuestas, y queda en auditoría', async () => {
    const antes = await denegaciones('terapeuta-paula')
    const n1 = s.ninos.n1!
    expect((await get('paula', `${T}/ninos/${n1}/ficha`)).statusCode).toBe(403)
    expect((await post('paula', `${T}/ninos/${n1}/propuestas`, { pregunta: '¿Algo?', fuentes: ['sesion'] })).statusCode).toBe(403)
    expect((await post('paula', `${T}/ninos/${n1}/sesiones`, { fecha: hoyLocal(), disciplina: 'fonoaudiologia', respuesta: 'Texto.' })).statusCode).toBe(403)
    expect(await denegaciones('terapeuta-paula')).toBe(antes + 3)
  })

  it('una terapeuta no abre propuestas, traducciones ni alertas de otro plan', async () => {
    const otraPropuesta = (await pool.query("SELECT id FROM propuesta LIMIT 1")).rows[0].id
    const otraAlerta = (await pool.query('SELECT id FROM alerta LIMIT 1')).rows[0].id
    expect((await get('paula', `${T}/propuestas/${otraPropuesta}`)).statusCode).toBe(403)
    expect((await post('paula', `${T}/propuestas/${otraPropuesta}/aprobar`)).statusCode).toBe(403)
    expect((await get('paula', `${T}/alertas/${otraAlerta}`)).statusCode).toBe(403)
  })

  it('docente y cuidadora no usan las rutas de terapeuta aunque tengan vínculo', async () => {
    for (const quien of ['rodrigo', 'marcela']) {
      expect((await get(quien, `${T}/ninos`)).statusCode).toBe(403)
      expect((await get(quien, `${T}/ninos/${s.ninos.n1}/ficha`)).statusCode).toBe(403)
    }
  })

  it('Daniela no ve a un niño sin vínculo (n4) aunque conozca su id; id mal formado da 400', async () => {
    expect((await get('daniela', `${T}/ninos/${s.ninos.n4}/ficha`)).statusCode).toBe(403)
    expect((await get('daniela', `${T}/ninos/no-es-uuid/ficha`)).statusCode).toBe(400)
  })

  it('sin token no hay acceso', async () => {
    const r = await app.inject({ method: 'GET', url: `${T}/ninos` })
    expect(r.json().error).toBe('sesion_expirada')
  })
})

describe('mi cuenta (C20)', () => {
  it('muestra la disciplina y guarda los avisos', async () => {
    const r = await get('daniela', `${T}/cuenta`)
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json()).toMatchObject({
      usuario: { email: 'daniela@neurored.test', rol: 'terapeuta' },
      disciplinaNombre: 'Terapia ocupacional',
      notificaciones: { propuestas: true, alertas: true, registros: true },
    })
    expect((await post('daniela', `${T}/notificaciones`, { propuestas: false, alertas: true, registros: false })).statusCode).toBe(204)
    expect((await get('daniela', `${T}/cuenta`)).json().notificaciones).toEqual({ propuestas: false, alertas: true, registros: false })
    expect((await post('daniela', `${T}/notificaciones`, { propuestas: false })).statusCode).toBe(400)
    expect((await get('rodrigo', `${T}/cuenta`)).statusCode).toBe(403)
  })
})
