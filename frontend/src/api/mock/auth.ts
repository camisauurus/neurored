import { ahoraISO } from '@/lib/fechas'
import { ApiError } from '../errors'
import type { Usuario } from '../types'
import { CLAVE_DEMO, CODIGO_2_PASOS_DEMO, CODIGO_RESPALDO_DEMO } from './fixtures'
import { escribir, latencia, leer } from './store'

const MAX_INTENTOS = 5
const BLOQUEO_MS = 15 * 60 * 1000

export interface ResultadoLogin {
  usuario: Usuario
  requiere2Pasos: boolean
}

export async function iniciarSesion(email: string, clave: string): Promise<ResultadoLogin> {
  const correo = email.trim().toLowerCase()
  const db = leer()

  const bloqueo = db.bloqueadoHasta[correo]
  if (bloqueo && new Date(bloqueo).getTime() > Date.now()) {
    await latencia(null)
    throw new ApiError('cuenta_bloqueada', undefined, { hasta: bloqueo })
  }

  const usuario = db.usuarios.find((u) => u.email === correo)
  // Cuenta desactivada: mismo mensaje que una clave incorrecta (no se revela su estado).
  if (!usuario || clave !== CLAVE_DEMO || usuario.activo === false) {
    escribir((d) => {
      const n = (d.intentosFallidos[correo] ?? 0) + 1
      d.intentosFallidos[correo] = n
      if (n >= MAX_INTENTOS) {
        d.bloqueadoHasta[correo] = new Date(Date.now() + BLOQUEO_MS).toISOString()
        d.intentosFallidos[correo] = 0
      }
    })
    await latencia(null)
    const bloqueadoAhora = leer().bloqueadoHasta[correo]
    if (bloqueadoAhora && new Date(bloqueadoAhora).getTime() > Date.now()) {
      throw new ApiError('cuenta_bloqueada', undefined, { hasta: bloqueadoAhora })
    }
    // Mismo mensaje exista o no la cuenta: no se revela qué correos están registrados.
    throw new ApiError('credenciales_invalidas', undefined, {
      restantes: MAX_INTENTOS - (leer().intentosFallidos[correo] ?? 0),
    })
  }

  escribir((d) => {
    delete d.intentosFallidos[correo]
    const u = d.usuarios.find((x) => x.id === usuario.id)
    if (u) u.ultimoIngreso = ahoraISO()
  })
  return latencia({ usuario, requiere2Pasos: usuario.requiere2Pasos })
}

export async function verificarCodigo(codigo: string): Promise<void> {
  await latencia(null)
  const limpio = codigo.trim().toUpperCase()
  if (limpio !== CODIGO_2_PASOS_DEMO && limpio !== CODIGO_RESPALDO_DEMO) throw new ApiError('codigo_invalido')
}

export async function solicitarRecuperacion(_email: string): Promise<void> {
  // Siempre responde igual, exista o no el correo.
  await latencia(null, 500)
}

// Con datos ficticios la sesión vive en sessionStorage y la maneja AuthProvider: estas funciones
// existen para que los datos ficticios y la API real tengan la misma forma.
export async function restaurarSesion(): Promise<Usuario | null> {
  return null
}

export async function cerrarSesion(): Promise<void> {}

export function alSesionExpirada(_cb: () => void): () => void {
  return () => {}
}
