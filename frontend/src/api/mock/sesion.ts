import { ApiError } from '../errors'
import type { Usuario } from '../types'
import { leer } from './store'

/**
 * En los datos ficticios, la "cookie de sesión" es la misma sesión que guarda
 * AuthProvider. El backend real sacará al usuario del token y volverá a revisar
 * rol, vínculo y consentimiento en cada ruta (RNF03).
 */
const SESION_KEY = 'neurored:sesion'

export function usuarioActual(): Usuario {
  let id: string | undefined
  try {
    const s = JSON.parse(sessionStorage.getItem(SESION_KEY) ?? 'null') as { usuarioId?: string; verificado?: boolean } | null
    if (s?.verificado) id = s.usuarioId
  } catch {
    id = undefined
  }
  const u = id ? leer().usuarios.find((x) => x.id === id) : undefined
  // Una cuenta desactivada por administración (F06) pierde el acceso aunque tenga sesión abierta.
  if (!u || u.activo === false) throw new ApiError('sin_permiso')
  return u
}

/** Niño o niña vinculado a la persona cuidadora (en el MVP, uno por cuenta). */
export function ninoDeFamilia(usuarioId: string) {
  const db = leer()
  const v = db.vinculos.find((x) => x.usuarioId === usuarioId && x.vigente)
  const nino = v && db.ninos.find((n) => n.id === v.ninoId)
  if (!v || !nino) throw new ApiError('sin_permiso')
  return { nino, parentesco: v.parentesco }
}

/** Simula la falta de red: si el navegador está sin conexión, la llamada falla (B09, G01). */
export function exigirConexion() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new ApiError('sin_conexion')
}
