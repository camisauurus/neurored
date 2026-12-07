import { SignJWT, jwtVerify } from 'jose'
import { ApiError } from '../../errores.ts'
import type { Rol } from '../acceso/politica.ts'

/**
 * Tokens firmados (HS256):
 * - acceso: 15 minutos, viaja en el encabezado Authorization y el frontend lo guarda solo en memoria.
 * - pre2pasos: 5 minutos, prueba que la clave fue correcta mientras falta el código de 2 pasos.
 * - enrolamiento: 15 minutos, lleva el secreto de 2 pasos recién creado hasta que se confirma con un
 *   primer código (el secreto ya lo ve la persona en pantalla; nunca se guarda sin confirmar).
 */
export const DURACION_ACCESO_S = 15 * 60
export const DURACION_PRE_2_PASOS_S = 5 * 60
export const DURACION_ENROLAMIENTO_S = 15 * 60

const EMISOR = 'neurored-api'

export interface ClaimsAcceso {
  sub: string
  rol: Rol
}

function clave(secreto: string): Uint8Array {
  return new TextEncoder().encode(secreto)
}

export function firmarAcceso(c: ClaimsAcceso, secreto: string): Promise<string> {
  return new SignJWT({ rol: c.rol, typ: 'acceso' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(c.sub)
    .setIssuer(EMISOR)
    .setIssuedAt()
    .setExpirationTime(`${DURACION_ACCESO_S}s`)
    .sign(clave(secreto))
}

export function firmarPre2Pasos(usuarioId: string, secreto: string): Promise<string> {
  return new SignJWT({ typ: 'pre2pasos' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(usuarioId)
    .setIssuer(EMISOR)
    .setIssuedAt()
    .setExpirationTime(`${DURACION_PRE_2_PASOS_S}s`)
    .sign(clave(secreto))
}

async function verificar(token: string, secreto: string, tipo: string) {
  try {
    const { payload } = await jwtVerify(token, clave(secreto), { issuer: EMISOR, algorithms: ['HS256'] })
    if (payload.typ !== tipo || typeof payload.sub !== 'string') throw new Error('tipo')
    return payload
  } catch {
    throw new ApiError('sesion_expirada')
  }
}

export async function verificarAcceso(token: string, secreto: string): Promise<ClaimsAcceso> {
  const p = await verificar(token, secreto, 'acceso')
  return { sub: p.sub!, rol: p.rol as Rol }
}

export async function verificarPre2Pasos(token: string, secreto: string): Promise<string> {
  return (await verificar(token, secreto, 'pre2pasos')).sub!
}

export function firmarEnrolamiento(usuarioId: string, secretoTotp: string, secreto: string): Promise<string> {
  return new SignJWT({ typ: 'enrolamiento', totp: secretoTotp })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(usuarioId)
    .setIssuer(EMISOR)
    .setIssuedAt()
    .setExpirationTime(`${DURACION_ENROLAMIENTO_S}s`)
    .sign(clave(secreto))
}

export async function verificarEnrolamiento(token: string, secreto: string): Promise<{ usuarioId: string; secretoTotp: string }> {
  const p = await verificar(token, secreto, 'enrolamiento')
  if (typeof p.totp !== 'string') throw new ApiError('sesion_expirada')
  return { usuarioId: p.sub!, secretoTotp: p.totp }
}
