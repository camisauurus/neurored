import { ApiError, type CodigoError } from '../errors'

/**
 * Cliente HTTP hacia la API de Node.js (`backend/`).
 *
 * - El token de acceso (15 min) vive solo en esta variable: nunca en localStorage ni sessionStorage.
 * - La cookie de renovación es HttpOnly y SameSite=Strict, por eso la API se sirve en el mismo
 *   origen (proxy de Vite en desarrollo). Si una petición responde "sesión expirada", se renueva
 *   una vez y se reintenta; si la renovación falla, se avisa a la sesión para volver a "Ingresar".
 * - Los errores del backend se traducen a los códigos que la interfaz ya conoce (`../errors`).
 */

const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')

let token: string | null = null
let fetchImpl: typeof fetch = (...a) => fetch(...a)
let renovando: Promise<boolean> | null = null
const alExpirar = new Set<() => void>()

export function fijarToken(t: string | null) {
  token = t
}

export function hayToken() {
  return token !== null
}

/** Solo para pruebas: reemplaza fetch (p. ej. con un frasco de cookies). */
export function usarFetch(f: typeof fetch) {
  fetchImpl = f
}

/** Avisa cuando la sesión ya no se puede renovar. Devuelve la función para dejar de escuchar. */
export function alSesionExpirada(cb: () => void): () => void {
  alExpirar.add(cb)
  return () => alExpirar.delete(cb)
}

/** Códigos que la interfaz traduce tal cual; el resto llega como "desconocido" con el original en el detalle. */
const CONOCIDOS = new Set<CodigoError>(['credenciales_invalidas', 'cuenta_bloqueada', 'codigo_invalido', 'sin_permiso', 'no_encontrado'])

interface CuerpoError {
  error?: string
  detalle?: Record<string, unknown>
  seguimiento?: string
}

function errorDe(estado: number, cuerpo: CuerpoError | null): ApiError {
  const codigo = cuerpo?.error ?? `http_${estado}`
  const detalle = { ...cuerpo?.detalle, codigo, ...(cuerpo?.seguimiento ? { seguimiento: cuerpo.seguimiento } : {}) }
  if (CONOCIDOS.has(codigo as CodigoError)) return new ApiError(codigo as CodigoError, undefined, detalle)
  return new ApiError('desconocido', codigo, detalle)
}

interface Opciones {
  cuerpo?: unknown
  signal?: AbortSignal
  /** No intentar renovar ante un 401 (rutas de autenticación). */
  sinRenovar?: boolean
}

async function enviar(metodo: 'GET' | 'POST', ruta: string, o: Opciones): Promise<Response> {
  const headers: Record<string, string> = {}
  if (o.cuerpo !== undefined) headers['content-type'] = 'application/json'
  if (token) headers.authorization = `Bearer ${token}`
  try {
    return await fetchImpl(`${BASE}${ruta}`, {
      method: metodo,
      headers,
      body: o.cuerpo === undefined ? undefined : JSON.stringify(o.cuerpo),
      credentials: 'same-origin',
      signal: o.signal,
    })
  } catch (e) {
    if (o.signal?.aborted || (e instanceof DOMException && e.name === 'AbortError')) throw new ApiError('cancelado')
    throw new ApiError('sin_conexion')
  }
}

async function leerJson(r: Response): Promise<unknown> {
  if (r.status === 204) return undefined
  const texto = await r.text()
  if (!texto) return undefined
  try {
    return JSON.parse(texto)
  } catch {
    throw new ApiError('desconocido', 'respuesta_invalida')
  }
}

/** Pide un token nuevo con la cookie de renovación. Las llamadas simultáneas comparten el intento. */
export function renovar(): Promise<boolean> {
  renovando ??= (async () => {
    try {
      const r = await enviar('POST', '/api/auth/renovar', { sinRenovar: true })
      if (!r.ok) {
        token = null
        return false
      }
      const j = (await leerJson(r)) as { accessToken?: string } | undefined
      token = j?.accessToken ?? null
      return token !== null
    } catch {
      return false
    } finally {
      renovando = null
    }
  })()
  return renovando
}

export async function peticion<T>(metodo: 'GET' | 'POST', ruta: string, o: Opciones = {}): Promise<T> {
  let r = await enviar(metodo, ruta, o)
  if (r.status === 401 && !o.sinRenovar) {
    const cuerpo = (await leerJson(r).catch(() => null)) as CuerpoError | null
    if (cuerpo?.error !== 'sesion_expirada') throw errorDe(401, cuerpo)
    if (await renovar()) {
      r = await enviar(metodo, ruta, o)
    } else {
      alExpirar.forEach((cb) => cb())
      throw errorDe(401, cuerpo)
    }
  }
  const cuerpo = await leerJson(r).catch((e: unknown) => {
    if (r.ok) throw e
    return null
  })
  if (!r.ok) throw errorDe(r.status, cuerpo as CuerpoError | null)
  return cuerpo as T
}

export const get = <T>(ruta: string, signal?: AbortSignal) => peticion<T>('GET', ruta, { signal })
export const post = <T = void>(ruta: string, cuerpo?: unknown, signal?: AbortSignal) => peticion<T>('POST', ruta, { cuerpo, signal })

/** Identificadores en la ruta: siempre codificados. */
export const seg = (id: string) => encodeURIComponent(id)

/** Lo que la API aún no ofrece: la pantalla muestra un error genérico en vez de datos inventados. */
export function noDisponible(servicio: string): never {
  throw new ApiError('desconocido', 'no_disponible_en_la_api', { servicio })
}
