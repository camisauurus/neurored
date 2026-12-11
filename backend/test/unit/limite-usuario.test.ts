import { describe, expect, it } from 'vitest'
import { ApiError } from '../../src/errores.ts'
import { crearLimitePorUsuario } from '../../src/limite-usuario.ts'

describe('límite por usuario', () => {
  it('cuenta por usuario y libera cupo cuando pasa la ventana', () => {
    let t = 0
    const l = crearLimitePorUsuario(2, 60_000, () => t)
    l.consumir('a')
    l.consumir('a')
    l.consumir('b') // otra cuenta no comparte el cupo
    let error: unknown
    try {
      l.consumir('a')
    } catch (e) {
      error = e
    }
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).codigo).toBe('demasiadas_solicitudes')
    expect((error as ApiError).detalle).toEqual({ reintentarEnS: 60 })
    t = 30_000
    expect(() => l.consumir('a')).toThrow()
    t = 60_000
    expect(() => l.consumir('a')).not.toThrow()
  })
})
