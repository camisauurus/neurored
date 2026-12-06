import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify'
import cookie from '@fastify/cookie'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import type { Config } from './config.ts'
import type { Pool } from './db.ts'
import { ApiError } from './errores.ts'
import type { Actor } from './modulos/acceso/repositorio.ts'
import { crearServicioAuth, SESION_MAX_HORAS, type SesionEmitida } from './modulos/auth/servicio.ts'
import { DURACION_PRE_2_PASOS_S, verificarAcceso } from './modulos/auth/tokens.ts'
import { crearServicioPermisos } from './modulos/familia/permisos.ts'

declare module 'fastify' {
  interface FastifyRequest {
    actor?: Actor
  }
}

const COOKIE_RENOVAR = 'nr_renovar'
const COOKIE_2_PASOS = 'nr_2pasos'
const RUTA_AUTH = '/api/auth'

const credenciales = z.object({ email: z.string().trim().email().max(254), clave: z.string().min(1).max(128) })
const codigo = z.object({ codigo: z.string().trim().min(6).max(32) })
const idUuid = z.object({ id: z.string().uuid() })

export interface OpcionesApp {
  /** Peticiones por minuto e IP a las rutas de autenticación (10 por omisión). */
  limiteAuthPorMinuto?: number
}

export function construirApp(
  config: Pick<Config, 'JWT_SECRETO' | 'FRONTEND_ORIGEN' | 'PRODUCCION'>,
  pool: Pool,
  opciones: OpcionesApp = {},
): FastifyInstance {
  const app = Fastify({
    logger: { level: config.PRODUCCION ? 'info' : 'warn', redact: ['req.headers.authorization', 'req.headers.cookie'] },
    trustProxy: 'loopback', // solo el proxy local agrega X-Forwarded-For
    bodyLimit: 64 * 1024,
    genReqId: () => randomUUID(),
  })

  const auth = crearServicioAuth(pool, config.JWT_SECRETO)
  const permisos = crearServicioPermisos(pool)

  void app.register(helmet, {
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    hsts: config.PRODUCCION,
  })
  void app.register(cookie)
  void app.register(rateLimit, { max: 120, timeWindow: '1 minute' })

  const opcionesCookie = (maxAgeS: number) => ({
    httpOnly: true,
    secure: config.PRODUCCION,
    sameSite: 'strict' as const,
    path: RUTA_AUTH,
    maxAge: maxAgeS,
  })

  // ---------- Manejo centralizado de errores: mensajes genéricos y código de seguimiento ----------

  app.setErrorHandler((error: unknown, req, reply) => {
    if (error instanceof ApiError) {
      return reply.status(error.estadoHttp).send({ error: error.codigo, detalle: error.detalle, seguimiento: req.id })
    }
    if (error instanceof z.ZodError) {
      return reply.status(400).send({
        error: 'datos_invalidos',
        detalle: { campos: error.issues.map((i) => i.path.join('.')) },
        seguimiento: req.id,
      })
    }
    const e = error as { statusCode?: number }
    if (e.statusCode === 429) return reply.status(429).send({ error: 'demasiadas_solicitudes', seguimiento: req.id })
    if (e.statusCode && e.statusCode < 500) return reply.status(e.statusCode).send({ error: 'datos_invalidos', seguimiento: req.id })
    req.log.error({ err: error }, 'error no controlado')
    return reply.status(500).send({ error: 'desconocido', seguimiento: req.id })
  })

  app.setNotFoundHandler((req, reply) => reply.status(404).send({ error: 'no_encontrado', seguimiento: req.id }))

  // ---------- Defensa CSRF: toda petición que cambia algo debe venir del frontend ----------

  app.addHook('onRequest', async (req) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return
    const origen = req.headers.origin
    const sitio = req.headers['sec-fetch-site']
    const permitido = origen ? origen === config.FRONTEND_ORIGEN : sitio === undefined || sitio === 'same-origin'
    if (!permitido) throw new ApiError('sin_permiso')
  })

  // ---------- Autenticación ----------

  async function exigirSesion(req: FastifyRequest): Promise<void> {
    const h = req.headers.authorization
    if (!h?.startsWith('Bearer ')) throw new ApiError('sesion_expirada')
    const claims = await verificarAcceso(h.slice(7), config.JWT_SECRETO)
    // Rol y estado se releen de la base: una cuenta desactivada pierde el acceso de inmediato.
    const u = await auth.usuarioActivo(claims.sub)
    req.actor = { id: u.id, rol: u.rol, activo: u.activo }
  }

  function entregarSesion(reply: FastifyReply, s: SesionEmitida) {
    reply.setCookie(COOKIE_RENOVAR, s.renovacion, opcionesCookie(SESION_MAX_HORAS * 3600))
    reply.clearCookie(COOKIE_2_PASOS, { path: RUTA_AUTH })
    return { usuario: s.usuario, requiere2Pasos: false, accessToken: s.accessToken }
  }

  const limiteAuth = { config: { rateLimit: { max: opciones.limiteAuthPorMinuto ?? 10, timeWindow: '1 minute' } } }

  app.get('/api/salud', async () => ({ ok: true }))

  app.post(`${RUTA_AUTH}/ingresar`, limiteAuth, async (req, reply) => {
    const { email, clave } = credenciales.parse(req.body)
    const r = await auth.iniciarSesion(email, clave, req.ip)
    if (r.requiere2Pasos) {
      reply.setCookie(COOKIE_2_PASOS, r.pre2Pasos, opcionesCookie(DURACION_PRE_2_PASOS_S))
      return { usuario: r.usuario, requiere2Pasos: true }
    }
    return entregarSesion(reply, r.sesion)
  })

  app.post(`${RUTA_AUTH}/verificar`, limiteAuth, async (req, reply) => {
    const pre = req.cookies[COOKIE_2_PASOS]
    if (!pre) throw new ApiError('sesion_expirada')
    const s = await auth.verificarCodigo(pre, codigo.parse(req.body).codigo, req.ip)
    return entregarSesion(reply, s)
  })

  app.post(`${RUTA_AUTH}/renovar`, limiteAuth, async (req, reply) => {
    const token = req.cookies[COOKIE_RENOVAR]
    if (!token) throw new ApiError('sesion_expirada')
    try {
      return entregarSesion(reply, await auth.renovar(token))
    } catch (e) {
      reply.clearCookie(COOKIE_RENOVAR, { path: RUTA_AUTH })
      throw e
    }
  })

  app.post(`${RUTA_AUTH}/salir`, async (req, reply) => {
    let usuarioId: string | null = null
    try {
      await exigirSesion(req)
      usuarioId = req.actor!.id
    } catch {
      // Salir siempre funciona, aunque el token de acceso ya haya vencido.
    }
    await auth.cerrarSesion(req.cookies[COOKIE_RENOVAR], usuarioId)
    reply.clearCookie(COOKIE_RENOVAR, { path: RUTA_AUTH })
    reply.clearCookie(COOKIE_2_PASOS, { path: RUTA_AUTH })
    return reply.status(204).send()
  })

  // ---------- Rutas con sesión: cada una declara su rol; lo no declarado no existe ----------

  app.register(async (privado) => {
    privado.addHook('onRequest', exigirSesion)

    privado.get('/api/yo', async (req) => auth.usuarioActivo(req.actor!.id))

    // HU09 · Consentimientos (persona cuidadora que es representante legal).
    privado.get('/api/familia/permisos', async (req) => permisos.listar(req.actor!))
    privado.post('/api/familia/permisos/:id/revocar', async (req) => permisos.revocar(req.actor!, idUuid.parse(req.params).id))
    privado.post('/api/familia/permisos/:id/autorizar', async (req) => permisos.autorizar(req.actor!, idUuid.parse(req.params).id))
  })

  return app
}
