import { describe, expect, it } from 'vitest'
import { CLAVE_DESARROLLO, claveValida, crearCifrador, estaCifrado, PREFIJO } from '../../src/modulos/cifrado/cifrado.ts'
import { leerConfig } from '../../src/config.ts'

const c = crearCifrador(CLAVE_DESARROLLO)
const TEXTO = 'Cambio de horario del tratamiento a la mañana; puede dar somnolencia.'

describe('cifrado por campo (AES-256-GCM)', () => {
  it('cifra y descifra sin dejar el texto a la vista', () => {
    const v = c.cifrar(TEXTO, 'registro.detalle')
    expect(v.startsWith(PREFIJO)).toBe(true)
    expect(estaCifrado(v)).toBe(true)
    expect(v).not.toContain('tratamiento')
    expect(c.descifrar(v, 'registro.detalle')).toBe(TEXTO)
  })

  it('el mismo texto da un valor distinto cada vez (iv aleatorio)', () => {
    expect(c.cifrar(TEXTO, 'registro.detalle')).not.toBe(c.cifrar(TEXTO, 'registro.detalle'))
  })

  it('no descifra con otra clave, en otro campo ni si se alteró', () => {
    const v = c.cifrar(TEXTO, 'registro.detalle')
    const otra = crearCifrador(Buffer.alloc(32, 7).toString('base64'))
    expect(() => otra.descifrar(v, 'registro.detalle')).toThrow()
    // Copiado al título o a una alerta, no sirve: el campo es dato asociado.
    expect(() => c.descifrar(v, 'registro.titulo')).toThrow()
    expect(() => c.descifrar(v, 'alerta.indicacion')).toThrow()
    const bytes = Buffer.from(v.slice(PREFIJO.length), 'base64')
    bytes[bytes.length - 1]! ^= 1
    expect(() => c.descifrar(PREFIJO + bytes.toString('base64'), 'registro.detalle')).toThrow()
    expect(() => c.descifrar('texto plano', 'registro.detalle')).toThrow()
    expect(() => c.descifrar(`${PREFIJO}AAAA`, 'registro.detalle')).toThrow()
  })

  it('exige una clave de 32 bytes en base64', () => {
    expect(claveValida(CLAVE_DESARROLLO)).toBe(true)
    expect(claveValida(Buffer.alloc(16).toString('base64'))).toBe(false)
    expect(claveValida('no es base64 !!')).toBe(false)
    expect(() => crearCifrador('corta')).toThrow(/32 bytes/)
  })

  it('en producción la configuración exige CLAVE_CIFRADO', () => {
    const base = { DATABASE_URL: 'postgres://x', JWT_SECRETO: 'x'.repeat(32) }
    expect(() => leerConfig({ ...base, PRODUCCION: 'true' })).toThrow(/CLAVE_CIFRADO/)
    expect(() => leerConfig({ ...base, PRODUCCION: 'true', CLAVE_CIFRADO: 'corta' })).toThrow(/CLAVE_CIFRADO/)
    expect(leerConfig({ ...base, PRODUCCION: 'true', CLAVE_CIFRADO: Buffer.alloc(32, 1).toString('base64') }).CLAVE_CIFRADO).toBeDefined()
    expect(leerConfig({ ...base }).CLAVE_CIFRADO).toBeUndefined()
  })
})
