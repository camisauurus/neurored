import { ahoraISO } from '@/lib/fechas'
import { ApiError } from '../errors'
import type { Usuario } from '../types'
import {
  CLAVE_DEMO,
  CODIGO_2_PASOS_DEMO,
  CODIGO_RESPALDO_DEMO,
  ENLACE_INVITACION_DEMO,
  ENLACE_RECUPERACION_DEMO,
  SECRETO_2_PASOS_DEMO,
} from './fixtures'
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

// ---------- Enlaces de un solo uso: contraseña nueva y primera configuración (A06, F05) ----------

export type TipoEnlace = 'recuperacion' | 'invitacion'

export interface ResultadoClave {
  /** La cuenta pide 2 pasos y aún no los tiene configurados. */
  configurar2Pasos: boolean
  /** Clave para la app autenticadora (base32). */
  secreto?: string
  /** otpauth://… para abrir la app autenticadora en el celular. */
  uri?: string
  /** Prueba temporal para confirmar el primer código. */
  enrolamiento?: string
}

const ENLACES: Record<string, { tipo: TipoEnlace; nombreCorto: string }> = {
  [ENLACE_RECUPERACION_DEMO]: { tipo: 'recuperacion', nombreCorto: 'Marcela' },
  [ENLACE_INVITACION_DEMO]: { tipo: 'invitacion', nombreCorto: 'Lucía Ferrer' },
}

/** A quién pertenece el enlace y para qué es. Un enlace vencido o usado: "enlace_invalido". */
export async function revisarEnlace(token: string): Promise<{ tipo: TipoEnlace; nombreCorto: string }> {
  const e = ENLACES[token]
  await latencia(null)
  if (!e) throw new ApiError('desconocido', 'enlace_invalido')
  return e
}

export async function crearClave(token: string, clave: string): Promise<ResultadoClave> {
  const { tipo } = await revisarEnlace(token)
  if (clave.length < 12 || clave.length > 128) throw new ApiError('desconocido', 'datos_invalidos')
  if (tipo === 'recuperacion') return { configurar2Pasos: false }
  return {
    configurar2Pasos: true,
    secreto: SECRETO_2_PASOS_DEMO,
    uri: `otpauth://totp/NeuroRed:lucia%40neurored.test?secret=${SECRETO_2_PASOS_DEMO}&issuer=NeuroRed`,
    enrolamiento: 'demo-enrolamiento',
  }
}

export async function activarDosPasos(_enrolamiento: string, codigo: string): Promise<{ codigosRespaldo: string[] }> {
  await latencia(null)
  if (codigo.trim() !== CODIGO_2_PASOS_DEMO) throw new ApiError('codigo_invalido')
  return { codigosRespaldo: Array.from({ length: 8 }, (_, i) => `NR-DEMO-${String(i + 1).padStart(4, '0')}`) }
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
