import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../errors'
import { iniciarSesion, verificarCodigo } from './auth'
import { CLAVE_DEMO, CODIGO_2_PASOS_DEMO } from './fixtures'
import { reiniciarDatos } from './store'

describe('autenticación con datos ficticios', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    reiniciarDatos()
  })

  async function intentar(email: string, clave: string) {
    const p = iniciarSesion(email, clave)
    p.catch(() => {}) // el rechazo se revisa después en cada prueba
    await vi.runAllTimersAsync()
    return p
  }

  it('la cuidadora entra sin 2 pasos y la terapeuta los necesita', async () => {
    await expect(intentar('marcela@neurored.test', CLAVE_DEMO)).resolves.toMatchObject({ requiere2Pasos: false })
    await expect(intentar('daniela@neurored.test', CLAVE_DEMO)).resolves.toMatchObject({ requiere2Pasos: true })
  })

  it('da el mismo error exista o no el correo', async () => {
    const existe = await intentar('marcela@neurored.test', 'mala').catch((e: ApiError) => e.codigo)
    const noExiste = await intentar('nadie@neurored.test', 'mala').catch((e: ApiError) => e.codigo)
    expect(existe).toBe('credenciales_invalidas')
    expect(noExiste).toBe('credenciales_invalidas')
  })

  it('bloquea la cuenta al quinto intento fallido (RNF02)', async () => {
    for (let i = 0; i < 4; i++) {
      await expect(intentar('marcela@neurored.test', 'mala')).rejects.toMatchObject({ codigo: 'credenciales_invalidas' })
    }
    await expect(intentar('marcela@neurored.test', 'mala')).rejects.toMatchObject({ codigo: 'cuenta_bloqueada' })
    // Bloqueada aunque ahora la clave sea correcta
    await expect(intentar('marcela@neurored.test', CLAVE_DEMO)).rejects.toMatchObject({ codigo: 'cuenta_bloqueada' })
  })

  it('valida el código de 2 pasos', async () => {
    const malo = verificarCodigo('000000')
    const bueno = verificarCodigo(CODIGO_2_PASOS_DEMO)
    malo.catch(() => {})
    await vi.runAllTimersAsync()
    await expect(malo).rejects.toMatchObject({ codigo: 'codigo_invalido' })
    await expect(bueno).resolves.toBeUndefined()
  })
})
