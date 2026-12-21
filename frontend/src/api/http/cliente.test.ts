import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../errors'
import * as auth from './auth'
import { alSesionExpirada, descargarArchivo, fijarToken, get, hayToken, nombreDescarga, post, subirArchivo, usarFetch } from './cliente'
import { admin } from './admin'

/** Servidor falso: cada ruta responde lo que diga la prueba y se anotan las peticiones. */
function servidor(rutas: Record<string, (init: RequestInit) => Response | Promise<Response>>) {
  const llamadas: { ruta: string; init: RequestInit }[] = []
  usarFetch((async (url: string, init: RequestInit) => {
    llamadas.push({ ruta: url, init })
    const r = rutas[`${init.method} ${url}`]
    if (!r) return Response.json({ error: 'no_encontrado' }, { status: 404 })
    return r(init)
  }) as typeof fetch)
  return llamadas
}

const json = (cuerpo: unknown, status = 200) => Response.json(cuerpo, { status })
const usuario = { id: 'u1', rol: 'terapeuta', nombre: 'Daniela M.' }

afterEach(() => fijarToken(null))

describe('cliente HTTP', () => {
  it('envía el token en memoria y JSON', async () => {
    const llamadas = servidor({ 'POST /api/terapeuta/ninos/a%2Fb/limite': () => new Response(null, { status: 204 }) })
    fijarToken('tok-1')
    await post('/api/terapeuta/ninos/a%2Fb/limite', { limite: 2 })
    const h = llamadas[0]!.init.headers as Record<string, string>
    expect(h.authorization).toBe('Bearer tok-1')
    expect(h['content-type']).toBe('application/json')
    expect(llamadas[0]!.init.body).toBe('{"limite":2}')
    expect(llamadas[0]!.init.credentials).toBe('same-origin')
  })

  it('con la sesión expirada renueva una vez y reintenta', async () => {
    let n = 0
    const llamadas = servidor({
      'GET /api/terapeuta/ninos': (init) =>
        (init.headers as Record<string, string>).authorization === 'Bearer nuevo' ? json([{ id: 'n1' }]) : json({ error: 'sesion_expirada' }, 401),
      'POST /api/auth/renovar': () => (n++, json({ accessToken: 'nuevo', usuario })),
    })
    fijarToken('viejo')
    // Dos peticiones a la vez comparten la misma renovación.
    const [a, b] = await Promise.all([get('/api/terapeuta/ninos'), get('/api/terapeuta/ninos')])
    expect(a).toEqual([{ id: 'n1' }])
    expect(b).toEqual([{ id: 'n1' }])
    expect(n).toBe(1)
    expect(llamadas.filter((l) => l.ruta === '/api/auth/renovar')).toHaveLength(1)
  })

  it('si no se puede renovar, avisa a la sesión', async () => {
    servidor({
      'GET /api/docente/estudiantes': () => json({ error: 'sesion_expirada' }, 401),
      'POST /api/auth/renovar': () => json({ error: 'sesion_expirada' }, 401),
    })
    const aviso = vi.fn()
    const dejar = alSesionExpirada(aviso)
    fijarToken('viejo')
    await expect(get('/api/docente/estudiantes')).rejects.toBeInstanceOf(ApiError)
    expect(aviso).toHaveBeenCalledOnce()
    expect(hayToken()).toBe(false)
    dejar()
  })

  it('traduce los errores del backend a los códigos de la interfaz', async () => {
    servidor({
      'GET /a': () => json({ error: 'sin_permiso', seguimiento: 's-1' }, 403),
      'GET /b': () => json({ error: 'ya_decidida', seguimiento: 's-2' }, 409),
      'GET /c': () => new Response('<html>', { status: 502 }),
    })
    await expect(get('/a')).rejects.toMatchObject({ codigo: 'sin_permiso', detalle: { seguimiento: 's-1' } })
    await expect(get('/b')).rejects.toMatchObject({ codigo: 'desconocido', message: 'ya_decidida', detalle: { codigo: 'ya_decidida' } })
    await expect(get('/c')).rejects.toMatchObject({ codigo: 'desconocido', detalle: { codigo: 'http_502' } })
  })

  it('sin red es "sin conexión" y cancelar es "cancelado"', async () => {
    usarFetch((async (_: string, init: RequestInit) => {
      if (init.signal?.aborted) throw new DOMException('abortado', 'AbortError')
      throw new TypeError('Failed to fetch')
    }) as typeof fetch)
    await expect(get('/x')).rejects.toMatchObject({ codigo: 'sin_conexion' })
    const c = new AbortController()
    c.abort()
    await expect(get('/x', c.signal)).rejects.toMatchObject({ codigo: 'cancelado' })
  })
})

describe('inicio de sesión por HTTP', () => {
  it('con 2 pasos, el token llega recién al verificar el código', async () => {
    servidor({
      'POST /api/auth/ingresar': () => json({ usuario, requiere2Pasos: true }),
      'POST /api/auth/verificar': () => json({ usuario, requiere2Pasos: false, accessToken: 'tok' }),
    })
    expect(await auth.iniciarSesion(' daniela@neurored.test ', 'clave')).toEqual({ usuario, requiere2Pasos: true })
    expect(hayToken()).toBe(false)
    await auth.verificarCodigo('123456')
    expect(hayToken()).toBe(true)
  })

  it('clave incorrecta conserva los intentos restantes', async () => {
    servidor({ 'POST /api/auth/ingresar': () => json({ error: 'credenciales_invalidas', detalle: { restantes: 3 } }, 401) })
    await expect(auth.iniciarSesion('x@y.cl', 'mal')).rejects.toMatchObject({ codigo: 'credenciales_invalidas', detalle: { restantes: 3 } })
  })

  it('al abrir la app recupera la sesión con la cookie, o no hay sesión', async () => {
    servidor({ 'POST /api/auth/renovar': () => json({ accessToken: 'tok', usuario }), 'GET /api/yo': () => json(usuario) })
    expect(await auth.restaurarSesion()).toEqual(usuario)
    servidor({ 'POST /api/auth/renovar': () => json({ error: 'sesion_expirada' }, 401) })
    expect(await auth.restaurarSesion()).toBeNull()
  })

  it('salir borra el token aunque la API no responda', async () => {
    servidor({})
    fijarToken('tok')
    await auth.cerrarSesion()
    expect(hayToken()).toBe(false)
  })
})

describe('administración y enlaces de la cuenta', () => {
  it('el periodo del impacto va en la consulta y el id de la cuenta codificado', async () => {
    const llamadas = servidor({
      'GET /api/admin/impacto?periodo=anio': () => json({ mes: 'noviembre 2026' }),
      'POST /api/admin/equipo/a%2Fb/estado': () => new Response(null, { status: 204 }),
    })
    expect(await admin.impacto('anio')).toEqual({ mes: 'noviembre 2026' })
    await admin.cambiarEstado('a/b', false)
    expect(llamadas[1]!.init.body).toBe('{"activo":false}')
  })

  it('un correo ya registrado llega como "correo_en_uso", que la pantalla reconoce', async () => {
    servidor({ 'POST /api/admin/equipo': () => json({ error: 'correo_en_uso', seguimiento: 's1' }, 409) })
    await expect(admin.crearTerapeuta({ nombre: 'X Y', email: 'x@y.cl', disciplina: 'psicologia' })).rejects.toMatchObject({
      codigo: 'desconocido',
      message: 'correo_en_uso',
    })
  })

  it('un enlace vencido llega como "enlace_invalido"', async () => {
    servidor({ 'POST /api/auth/enlace': () => json({ error: 'enlace_invalido' }, 410) })
    await expect(auth.revisarEnlace('x'.repeat(43))).rejects.toMatchObject({ codigo: 'desconocido', message: 'enlace_invalido' })
  })

  it('sube un archivo como cuerpo crudo, con sus cabeceras, y renueva la sesión si expiró', async () => {
    let intentos = 0
    const llamadas = servidor({
      'POST /api/terapeuta/ninos/n1/documentos': () =>
        ++intentos === 1 ? json({ error: 'sesion_expirada' }, 401) : json({ id: 'd1', titulo: 'Informe' }, 201),
      'POST /api/auth/renovar': () => json({ accessToken: 'tok-2' }),
    })
    fijarToken('tok-1')
    const pdf = new Blob(['%PDF-1.4'])
    const r = await subirArchivo<{ id: string }>('/api/terapeuta/ninos/n1/documentos', pdf, 'application/pdf', { 'x-documento-titulo': 'Informe' })
    expect(r.id).toBe('d1')
    const ultima = llamadas.at(-1)!
    const h = ultima.init.headers as Record<string, string>
    expect(h['content-type']).toBe('application/pdf')
    expect(h['x-documento-titulo']).toBe('Informe')
    expect(h.authorization).toBe('Bearer tok-2')
    expect(ultima.init.body).toBe(pdf)
  })

  it('descarga un archivo con el nombre de Content-Disposition, y traduce los errores', async () => {
    servidor({
      'GET /api/terapeuta/documentos/d1/archivo': () =>
        new Response('%PDF-1.4', {
          headers: { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="Evaluaci_n.pdf"; filename*=UTF-8''Evaluaci%C3%B3n.pdf` },
        }),
      'GET /api/terapeuta/documentos/d2/archivo': () => json({ error: 'sin_permiso' }, 403),
    })
    const r = await descargarArchivo('/api/terapeuta/documentos/d1/archivo')
    expect(r.nombre).toBe('Evaluación.pdf')
    expect(await r.archivo.text()).toBe('%PDF-1.4')
    await expect(descargarArchivo('/api/terapeuta/documentos/d2/archivo')).rejects.toMatchObject({ codigo: 'sin_permiso' })
    expect(nombreDescarga('attachment; filename="a.pdf"')).toBe('a.pdf')
    expect(nombreDescarga(null)).toBe('documento.pdf')
  })
})
