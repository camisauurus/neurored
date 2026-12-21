import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import 'dotenv/config'
import { construirApp } from '../../src/app.ts'
import { comoUsuario, crearPool, type Pool } from '../../src/db.ts'
import { codigoTotpActual } from '../../src/modulos/auth/credenciales.ts'
import { almacenMemoria } from '../../src/modulos/documentos/almacen.ts'
import { MAX_DOCUMENTO_BYTES } from '../../src/modulos/documentos/archivo.ts'
import { migrar } from '../../scripts/migrar.ts'
import { CLAVE_DEMO, SECRETO_TOTP_DEMO, sembrar, type Semilla } from '../../scripts/semilla.ts'

/**
 * C21–C23 · Documentos del caso contra PostgreSQL: la terapeuta sube un PDF, lo lista y lo descarga;
 * el archivo y su título quedan cifrados; nadie más (otra terapeuta sin consentimiento, la escuela, la
 * familia) puede verlos, y cada denegación queda en auditoría.
 */

const URL = process.env.TEST_DATABASE_URL
const ORIGEN = 'http://localhost:5173'
if (!URL) throw new Error('Define TEST_DATABASE_URL para las pruebas de integración (ver .env.example)')

let pool: Pool
let app: ReturnType<typeof construirApp>
let s: Semilla
const almacen = almacenMemoria()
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
  app = construirApp({ JWT_SECRETO: 'prueba-'.repeat(8), FRONTEND_ORIGEN: ORIGEN, PRODUCCION: false }, pool, { limiteAuthPorMinuto: 10_000, limiteDocumentosPorMinuto: 1_000, almacenDocumentos: almacen })
  for (const [k, email] of Object.entries({ daniela: 'daniela@neurored.test', paula: 'paula@neurored.test', rodrigo: 'rodrigo@neurored.test', marcela: 'marcela@neurored.test', soto: 'soto@neurored.test' })) {
    tokens[k] = await ingresar(email)
  }
}, 60_000)

afterAll(async () => {
  await app?.close()
  await pool?.end()
})

const T = '/api/terapeuta'
const pdf = (extra = '') => Buffer.from(`%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n${extra}\ntrailer << >>\n%%EOF\n`, 'latin1')

const subir = (quien: string, ninoId: string, cuerpo: Buffer, titulo = 'Informe de evaluación', nombre = 'Evaluación T.O. marzo.pdf', extra: Record<string, string> = {}) =>
  app.inject({
    method: 'POST',
    url: `${T}/ninos/${ninoId}/documentos`,
    payload: cuerpo,
    headers: {
      authorization: `Bearer ${tokens[quien]}`,
      origin: ORIGEN,
      'content-type': 'application/pdf',
      'x-documento-titulo': encodeURIComponent(titulo),
      'x-documento-nombre': encodeURIComponent(nombre),
      ...extra,
    },
  })
const get = (quien: string, url: string) => app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${tokens[quien]}` } })
const auditoria = async (accion: string) =>
  (await pool.query<{ recurso: string; detalle: Record<string, unknown> }>('SELECT recurso, detalle FROM auditoria WHERE accion = $1 ORDER BY creado_en', [accion])).rows

describe('documentos del caso', () => {
  let docId = ''
  const original = pdf('2 0 obj << /Type /Page >> endobj')

  it('la terapeuta sube un PDF y queda cifrado, con su evento en el historial', async () => {
    const r = await subir('daniela', s.ninos.n1!, original)
    expect(r.statusCode, r.body).toBe(201)
    const d = r.json()
    expect(d).toMatchObject({ titulo: 'Informe de evaluación', nombre: 'Evaluación T.O. marzo.pdf', tamano: original.length, autor: 'Daniela M.' })
    docId = d.id

    // El archivo guardado no es el PDF: está cifrado (formato NRA1).
    const [guardado] = [...almacen.archivos.values()]
    expect(guardado!.subarray(0, 4).toString()).toBe('NRA1')
    expect(guardado!.includes('%PDF')).toBe(false)

    // El título y el nombre van cifrados en la base; el historial no los repite.
    const fila = (await pool.query('SELECT metadatos, estado FROM documento WHERE id = $1', [docId])).rows[0]
    expect(fila.estado).toBe('subido')
    expect(fila.metadatos.titulo).toMatch(/^nrc1:/)
    expect(JSON.stringify(fila.metadatos)).not.toContain('evaluación')
    const ev = (await pool.query("SELECT detalle FROM evento_ficha WHERE accion = 'Subió un documento'")).rows
    expect(ev).toHaveLength(1)
    expect(ev[0].detalle).toMatch(/^PDF de \d+ KB\.$/)
    expect(await auditoria('documento.subir')).toEqual([{ recurso: `documento:${docId}`, detalle: { tamano: original.length } }])
  })

  it('lista los documentos del niño o niña, lo más reciente primero', async () => {
    expect((await subir('daniela', s.ninos.n1!, pdf(), 'Informe escolar', 'escolar.pdf')).statusCode).toBe(201)
    const r = await get('daniela', `${T}/ninos/${s.ninos.n1}/documentos`)
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json().nino.codigo).toBe('NR-0142')
    expect(r.json().documentos.map((d: { titulo: string }) => d.titulo)).toEqual(['Informe escolar', 'Informe de evaluación'])
    // Otro niño o niña de la misma terapeuta no tiene documentos.
    expect((await get('daniela', `${T}/ninos/${s.ninos.n2}/documentos`)).json().documentos).toEqual([])
  })

  it('la descarga entrega el mismo PDF, con cabeceras seguras, y queda en auditoría', async () => {
    const r = await get('daniela', `${T}/documentos/${docId}/archivo`)
    expect(r.statusCode, r.body).toBe(200)
    expect(r.headers['content-type']).toBe('application/pdf')
    expect(r.headers['content-disposition']).toBe(
      `attachment; filename="Evaluaci_n T.O. marzo.pdf"; filename*=UTF-8''${encodeURIComponent('Evaluación T.O. marzo.pdf')}`,
    )
    expect(r.headers['cache-control']).toBe('no-store')
    expect(r.headers['x-content-type-options']).toBe('nosniff')
    expect(r.rawPayload.equals(original)).toBe(true)
    expect((await auditoria('documento.descargar')).map((a) => a.recurso)).toEqual([`documento:${docId}`])
  })

  it('un archivo alterado en el almacenamiento no se entrega', async () => {
    const [clave, datos] = [...almacen.archivos.entries()].find(([k]) => k.includes(docId))!
    const alterado = Buffer.from(datos)
    alterado[alterado.length - 1] = alterado[alterado.length - 1]! ^ 1
    almacen.archivos.set(clave, alterado)
    try {
      expect((await get('daniela', `${T}/documentos/${docId}/archivo`)).statusCode).toBe(500)
    } finally {
      almacen.archivos.set(clave, datos)
    }
  })

  it('rechaza lo que no es un PDF válido o seguro', async () => {
    const motivo = async (r: Awaited<ReturnType<typeof subir>>) => {
      expect(r.statusCode, r.body).toBe(400)
      return r.json().detalle?.motivo
    }
    expect(await motivo(await subir('daniela', s.ninos.n1!, Buffer.from('MZ ejecutable disfrazado %%EOF')))).toBe('no_es_pdf')
    expect(await motivo(await subir('daniela', s.ninos.n1!, Buffer.from('%PDF-1.4 cortado')))).toBe('pdf_incompleto')
    expect(await motivo(await subir('daniela', s.ninos.n1!, pdf('<< /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>')))).toBe('pdf_activo')
    expect(await motivo(await subir('daniela', s.ninos.n1!, pdf('<< /S /Java#53cript >>')))).toBe('pdf_activo')
    expect(await motivo(await subir('daniela', s.ninos.n1!, pdf(), '   '))).toBe('titulo')
    const grande = Buffer.concat([pdf(), Buffer.alloc(MAX_DOCUMENTO_BYTES)])
    expect(await motivo(await subir('daniela', s.ninos.n1!, grande))).toBe('muy_grande')
    // Un JSON en lugar del archivo tampoco sirve.
    const json = await app.inject({
      method: 'POST',
      url: `${T}/ninos/${s.ninos.n1}/documentos`,
      payload: { titulo: 'x' },
      headers: { authorization: `Bearer ${tokens.daniela}`, origin: ORIGEN },
    })
    expect(json.statusCode).toBe(400)
    // Nada de lo rechazado quedó guardado.
    expect(Number((await pool.query('SELECT count(*) FROM documento')).rows[0].count)).toBe(2)
    expect(almacen.archivos.size).toBe(2)
  })

  it('sin el origen del frontend no se puede subir (CSRF)', async () => {
    const r = await subir('daniela', s.ninos.n1!, pdf(), 'x', 'x.pdf', { origin: 'https://otro.example' })
    expect(r.statusCode).toBe(403)
  })

  it('nadie más ve ni sube documentos, y cada intento queda en auditoría', async () => {
    const antes = (await auditoria('acceso.denegado')).length
    // Paula tiene vínculo con T. pero sin consentimiento; Rodrigo es docente; Marcela es la familia; Soto es salud.
    for (const quien of ['paula', 'rodrigo', 'marcela', 'soto']) {
      expect((await get(quien, `${T}/ninos/${s.ninos.n1}/documentos`)).statusCode, quien).toBe(403)
      expect((await get(quien, `${T}/documentos/${docId}/archivo`)).statusCode, quien).toBe(403)
      expect((await subir(quien, s.ninos.n1!, pdf())).statusCode, quien).toBe(403)
    }
    // Daniela no tiene vínculo con A. (NR-0127): no puede subirle documentos.
    expect((await subir('daniela', s.ninos.n6!, pdf())).statusCode).toBe(403)
    // Un id inexistente responde igual que uno ajeno.
    expect((await get('daniela', `${T}/documentos/00000000-0000-4000-8000-000000000000/archivo`)).statusCode).toBe(403)
    expect((await auditoria('acceso.denegado')).length - antes).toBe(4 * 3 + 2)
  })

  it('la seguridad por filas oculta la tabla a la escuela, la familia y salud', async () => {
    for (const clave of ['docente-rodrigo', 'cuidadora-marcela', 'salud-soto', 'terapeuta-paula']) {
      const n = await comoUsuario(pool, s.usuarios[clave]!, async (c) => Number((await c.query('SELECT count(*) FROM documento')).rows[0].count))
      expect(n, clave).toBe(0)
    }
    const daniela = await comoUsuario(pool, s.usuarios['terapeuta-daniela']!, async (c) => Number((await c.query('SELECT count(*) FROM documento')).rows[0].count))
    expect(daniela).toBe(2)
  })
})
