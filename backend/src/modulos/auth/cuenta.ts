import { randomBytes } from 'node:crypto'
import * as OTPAuth from 'otpauth'
import { comoSistema, type Cliente, type Pool } from '../../db.ts'
import { ApiError } from '../../errores.ts'
import { auditar } from '../auditoria/auditoria.ts'
import type { Correo } from '../correo/correo.ts'
import { CLAVE_MAX, CLAVE_MIN, hashClave, normalizarCodigoRespaldo, nuevoSecretoTotp, sha256, tokenAleatorio, verificarTotp } from './credenciales.ts'
import { firmarEnrolamiento, verificarEnrolamiento } from './tokens.ts'
import { usuarioPorEmail, usuarioPorId } from './usuarios.ts'

/**
 * Enlaces de un solo uso para la contraseña (A06) y la primera configuración de la cuenta (F05):
 * - recuperación: lo pide la persona desde "¿Olvidó su contraseña?"; vence en 30 minutos.
 * - invitación: lo genera administración al crear una cuenta del equipo; vence en 72 horas.
 * Solo se guarda el hash del token; el enlace va en el fragmento (#) para que no quede en los
 * registros de ningún servidor ni en el Referer. Usarlo cierra todas las sesiones abiertas.
 */

export type TipoEnlace = 'recuperacion' | 'invitacion'

export const VIGENCIA_MIN: Record<TipoEnlace, number> = { recuperacion: 30, invitacion: 72 * 60 }
/** Solicitudes de recuperación por cuenta y hora: más que eso no genera otro correo. */
export const MAX_RECUPERACIONES_HORA = 3
export const CODIGOS_RESPALDO = 8

const ISSUER_TOTP = 'NeuroRed'

export interface ResultadoClave {
  /** La cuenta pide 2 pasos y aún no los tiene: hay que configurarlos antes de ingresar. */
  configurar2Pasos: boolean
  secreto?: string
  /** otpauth://… para la app autenticadora. */
  uri?: string
  /** Prueba de 15 minutos para confirmar el primer código. */
  enrolamiento?: string
}

export interface ServicioCuenta {
  solicitarRecuperacion(email: string, ip: string | null): Promise<void>
  /** Para quien abre el enlace: a quién pertenece y para qué es (sin datos sensibles). */
  enlace(token: string): Promise<{ tipo: TipoEnlace; nombreCorto: string }>
  cambiarClave(token: string, clave: string, ip: string | null): Promise<ResultadoClave>
  activarDosPasos(enrolamiento: string, codigo: string, ip: string | null): Promise<{ codigosRespaldo: string[] }>
  /** Crea el enlace dentro de la transacción de quien lo pide (administración al crear una cuenta). */
  crearEnlace(c: Cliente, usuarioId: string, tipo: TipoEnlace): Promise<string>
  /** Correo con el enlace; se llama después de confirmar la transacción. */
  enviarEnlace(para: string, nombreCorto: string, tipo: TipoEnlace, token: string): Promise<void>
}

const enlaceInvalido = () => new ApiError('enlace_invalido')

/** Códigos de respaldo legibles: "NR-7KQ4-M2XP" (sin 0/O ni 1/I). */
function codigoRespaldo(): string {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const b = randomBytes(8)
  const s = Array.from(b, (x) => alfabeto[x % alfabeto.length]).join('')
  return `NR-${s.slice(0, 4)}-${s.slice(4)}`
}

export function crearServicioCuenta(pool: Pool, secretoJwt: string, correo: Correo, urlApp: string): ServicioCuenta {
  async function crearEnlace(c: Cliente, usuarioId: string, tipo: TipoEnlace): Promise<string> {
    // Un enlace nuevo deja sin efecto los anteriores del mismo tipo.
    await c.query('UPDATE token_cuenta SET expira_en = now() WHERE usuario_id = $1 AND tipo = $2 AND usado_en IS NULL AND expira_en > now()', [usuarioId, tipo])
    const token = tokenAleatorio()
    await c.query(
      `INSERT INTO token_cuenta (usuario_id, tipo, token_hash, expira_en) VALUES ($1, $2, $3, now() + make_interval(mins => $4))`,
      [usuarioId, tipo, sha256(token), VIGENCIA_MIN[tipo]],
    )
    return token
  }

  async function enviarEnlace(para: string, nombreCorto: string, tipo: TipoEnlace, token: string) {
    const url = `${urlApp}/restablecer#${token}`
    const m =
      tipo === 'recuperacion'
        ? {
            asunto: 'NeuroRed · Crear una contraseña nueva',
            texto: `Hola, ${nombreCorto}:\n\nPidió crear una contraseña nueva para NeuroRed. Use este enlace (vence en 30 minutos y sirve una sola vez):\n\n${url}\n\nSi no lo pidió, ignore este correo: su contraseña actual sigue igual.`,
          }
        : {
            asunto: 'NeuroRed · Su cuenta del equipo',
            texto: `Hola, ${nombreCorto}:\n\nLa fundación creó su cuenta en NeuroRed. Use este enlace para crear su contraseña y configurar la verificación en 2 pasos (vence en 72 horas y sirve una sola vez):\n\n${url}`,
          }
    try {
      await correo.enviar({ para, ...m })
    } catch (e) {
      // El enlace sigue vigente: la persona puede pedir otro desde "¿Olvidó su contraseña?".
      console.error('[correo] No se pudo enviar el enlace:', (e as Error).message)
    }
  }

  /** Token vigente y sin usar (bloqueado para esta transacción), o "enlace inválido". */
  async function tokenVigente(c: Cliente, token: string) {
    const r = await c.query<{ id: string; usuario_id: string; tipo: TipoEnlace }>(
      `SELECT id, usuario_id, tipo FROM token_cuenta
       WHERE token_hash = $1 AND usado_en IS NULL AND expira_en > now() FOR UPDATE`,
      [sha256(token)],
    )
    const t = r.rows[0]
    if (!t) throw enlaceInvalido()
    const u = await usuarioPorId(c, t.usuario_id)
    if (!u || !u.activo) throw enlaceInvalido()
    return { t, u }
  }

  return {
    crearEnlace,
    enviarEnlace,

    async solicitarRecuperacion(emailBruto, ip) {
      const email = emailBruto.trim().toLowerCase()
      const envio = await comoSistema(pool, async (c) => {
        const u = await usuarioPorEmail(c, email)
        // Exista o no la cuenta, la respuesta es la misma: no se revela qué correos están registrados.
        if (!u || !u.activo) return null
        const n = await c.query<{ n: string }>(
          `SELECT count(*) AS n FROM token_cuenta WHERE usuario_id = $1 AND tipo = 'recuperacion' AND creado_en > now() - interval '1 hour'`,
          [u.id],
        )
        if (Number(n.rows[0]!.n) >= MAX_RECUPERACIONES_HORA) {
          await auditar(c, { actorId: u.id, accion: 'auth.recuperacion_limitada', ip })
          return null
        }
        const token = await crearEnlace(c, u.id, 'recuperacion')
        await auditar(c, { actorId: u.id, accion: 'auth.recuperacion_solicitada', ip })
        return { para: u.email, nombre: u.nombre_corto, token }
      })
      if (envio) await enviarEnlace(envio.para, envio.nombre, 'recuperacion', envio.token)
    },

    async enlace(token) {
      return comoSistema(pool, async (c) => {
        const { t, u } = await tokenVigente(c, token)
        return { tipo: t.tipo, nombreCorto: u.nombre_corto }
      })
    },

    async cambiarClave(token, clave, ip) {
      if (clave.length < CLAVE_MIN || clave.length > CLAVE_MAX) throw new ApiError('datos_invalidos', { campos: ['clave'] })
      // El hash (lento) se calcula antes de abrir la transacción.
      const hash = await hashClave(clave)
      return comoSistema(pool, async (c) => {
        const { t, u } = await tokenVigente(c, token)
        await c.query('UPDATE usuario SET clave_hash = $1 WHERE id = $2', [hash, u.id])
        await c.query('UPDATE token_cuenta SET usado_en = now() WHERE id = $1', [t.id])
        // Los demás enlaces de la cuenta dejan de servir y se cierran todas sus sesiones.
        await c.query('UPDATE token_cuenta SET expira_en = now() WHERE usuario_id = $1 AND usado_en IS NULL AND expira_en > now()', [u.id])
        await c.query('UPDATE sesion_auth SET revocada_en = now() WHERE usuario_id = $1 AND revocada_en IS NULL', [u.id])
        await c.query('DELETE FROM intento_login WHERE email = $1', [u.email])
        await auditar(c, { actorId: u.id, accion: 'auth.clave_cambiada', detalle: { via: t.tipo }, ip })

        if (!u.requiere_2_pasos || u.totp_secreto) return { configurar2Pasos: false }
        const secreto = nuevoSecretoTotp()
        const uri = new OTPAuth.TOTP({ issuer: ISSUER_TOTP, label: u.email, secret: OTPAuth.Secret.fromBase32(secreto), digits: 6, period: 30, algorithm: 'SHA1' }).toString()
        return { configurar2Pasos: true, secreto, uri, enrolamiento: await firmarEnrolamiento(u.id, secreto, secretoJwt) }
      })
    },

    async activarDosPasos(enrolamiento, codigo, ip) {
      const { usuarioId, secretoTotp } = await verificarEnrolamiento(enrolamiento, secretoJwt)
      if (!verificarTotp(secretoTotp, codigo.trim())) throw new ApiError('codigo_invalido')
      const codigos = Array.from({ length: CODIGOS_RESPALDO }, codigoRespaldo)
      return comoSistema(pool, async (c) => {
        const r = await c.query('UPDATE usuario SET totp_secreto = $1 WHERE id = $2 AND activo AND totp_secreto IS NULL', [secretoTotp, usuarioId])
        if (r.rowCount !== 1) throw enlaceInvalido()
        await c.query('DELETE FROM codigo_respaldo WHERE usuario_id = $1', [usuarioId])
        for (const k of codigos) {
          await c.query('INSERT INTO codigo_respaldo (usuario_id, codigo_hash) VALUES ($1, $2)', [usuarioId, sha256(normalizarCodigoRespaldo(k))])
        }
        await auditar(c, { actorId: usuarioId, accion: 'auth.2pasos_activado', ip })
        return { codigosRespaldo: codigos }
      })
    },
  }
}
