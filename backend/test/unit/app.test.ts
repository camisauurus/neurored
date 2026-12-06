import { afterAll, describe, expect, it } from 'vitest'
import { construirApp } from '../../src/app.ts'
import type { Pool } from '../../src/db.ts'

/** Comportamiento HTTP que no necesita base de datos: el pool falla si alguien lo usa. */
const poolInerte = {
  connect: () => Promise.reject(new Error('sin base de datos en pruebas unitarias')),
} as unknown as Pool

const app = construirApp({ JWT_SECRETO: 's'.repeat(40), FRONTEND_ORIGEN: 'http://localhost:5173', PRODUCCION: false }, poolInerte)
afterAll(() => app.close())

describe('API · borde HTTP', () => {
  it('sin token, las rutas privadas responden sesion_expirada', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/familia/permisos' })
    expect(r.statusCode).toBe(401)
    expect(r.json()).toMatchObject({ error: 'sesion_expirada' })
  })

  it('una ruta no declarada responde 404 con código estable', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/no-existe' })
    expect(r.statusCode).toBe(404)
    expect(r.json()).toMatchObject({ error: 'no_encontrado' })
  })

  it('rechaza un POST desde otro sitio (CSRF) antes de tocar la base', async () => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/auth/ingresar',
      headers: { origin: 'https://sitio-malicioso.example' },
      payload: { email: 'a@b.cl', clave: 'x' },
    })
    expect(r.statusCode).toBe(403)
    expect(r.json()).toMatchObject({ error: 'sin_permiso' })
  })

  it('valida el cuerpo con un esquema: datos inválidos → 400 sin detalles internos', async () => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/auth/ingresar',
      headers: { origin: 'http://localhost:5173' },
      payload: { email: 'no-es-correo', clave: '' },
    })
    expect(r.statusCode).toBe(400)
    expect(r.json()).toMatchObject({ error: 'datos_invalidos', detalle: { campos: ['email', 'clave'] } })
  })

  it('verificar sin haber ingresado la clave responde sesion_expirada', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/auth/verificar', headers: { origin: 'http://localhost:5173' }, payload: { codigo: '123456' } })
    expect(r.statusCode).toBe(401)
  })

  it('un error inesperado responde mensaje genérico con código de seguimiento', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/auth/ingresar', headers: { origin: 'http://localhost:5173' }, payload: { email: 'a@b.cl', clave: 'x' } })
    expect(r.statusCode).toBe(500)
    const cuerpo = r.json()
    expect(cuerpo.error).toBe('desconocido')
    expect(cuerpo.seguimiento).toMatch(/^[0-9a-f-]{36}$/)
    expect(JSON.stringify(cuerpo)).not.toContain('base de datos')
  })

  it('envía cabeceras de seguridad', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/salud' })
    expect(r.headers['x-content-type-options']).toBe('nosniff')
    expect(r.headers['content-security-policy']).toContain("default-src 'none'")
  })
})
