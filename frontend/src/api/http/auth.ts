import { ApiError } from '../errors'
import type { ResultadoClave, TipoEnlace } from '../mock/auth'
import type { Usuario } from '../types'
import { alSesionExpirada, fijarToken, peticion, renovar } from './cliente'

/**
 * Inicio de sesión contra la API. El token de acceso queda en memoria (`cliente.ts`); la cookie de
 * renovación (HttpOnly) y la cookie temporal de 2 pasos las maneja el navegador.
 */

export interface ResultadoLogin {
  usuario: Usuario
  requiere2Pasos: boolean
}

interface RespuestaSesion {
  usuario: Usuario
  requiere2Pasos: boolean
  accessToken?: string
}

const A = '/api/auth'

export async function iniciarSesion(email: string, clave: string): Promise<ResultadoLogin> {
  const r = await peticion<RespuestaSesion>('POST', `${A}/ingresar`, { cuerpo: { email: email.trim(), clave }, sinRenovar: true })
  fijarToken(r.accessToken ?? null)
  return { usuario: r.usuario, requiere2Pasos: r.requiere2Pasos }
}

export async function verificarCodigo(codigo: string): Promise<void> {
  const r = await peticion<RespuestaSesion>('POST', `${A}/verificar`, { cuerpo: { codigo: codigo.trim() }, sinRenovar: true })
  if (!r.accessToken) throw new ApiError('codigo_invalido')
  fijarToken(r.accessToken)
}

/** La respuesta es la misma exista o no el correo. */
export async function solicitarRecuperacion(email: string): Promise<void> {
  await peticion('POST', `${A}/recuperar`, { cuerpo: { email: email.trim() }, sinRenovar: true })
}

export function revisarEnlace(token: string): Promise<{ tipo: TipoEnlace; nombreCorto: string }> {
  return peticion('POST', `${A}/enlace`, { cuerpo: { token }, sinRenovar: true })
}

export function crearClave(token: string, clave: string): Promise<ResultadoClave> {
  return peticion('POST', `${A}/clave`, { cuerpo: { token, clave }, sinRenovar: true })
}

export function activarDosPasos(enrolamiento: string, codigo: string): Promise<{ codigosRespaldo: string[] }> {
  return peticion('POST', `${A}/2pasos/activar`, { cuerpo: { enrolamiento, codigo: codigo.trim() }, sinRenovar: true })
}

/** Al abrir la app: si la cookie de renovación sigue vigente, recupera la sesión sin pedir la clave. */
export async function restaurarSesion(): Promise<Usuario | null> {
  if (!(await renovar())) return null
  try {
    return await peticion<Usuario>('GET', '/api/yo')
  } catch {
    fijarToken(null)
    return null
  }
}

export async function cerrarSesion(): Promise<void> {
  try {
    await peticion('POST', `${A}/salir`, { sinRenovar: true })
  } catch {
    // Salir siempre funciona del lado del navegador.
  } finally {
    fijarToken(null)
  }
}

export { alSesionExpirada }
