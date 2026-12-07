import { describe, expect, it } from 'vitest'
import { puedeGestionarConsentimientos, puedeVerNino, type ConsentimientoDato, type ContextoAcceso, type Rol } from '../../src/modulos/acceso/politica.ts'

const HOY = '2026-12-06'
const vinculo = { vigente: true, esRepresentante: false }

function ctx(rol: Rol, extra: Partial<ContextoAcceso> = {}): ContextoAcceso {
  return { usuario: { id: 'u1', rol, activo: true }, vinculo, consentimientos: [], hoy: HOY, ...extra }
}

function consentimiento(actor: ConsentimientoDato['actor'], extra: Partial<ConsentimientoDato> = {}): ConsentimientoDato {
  return { actor, usuarioId: 'u1', otorgadoEn: '2026-11-05T12:00:00Z', revocadoEn: null, vigenteHasta: null, ...extra }
}

describe('puedeVerNino (rol + vínculo + consentimiento, denegar por defecto)', () => {
  it('la persona cuidadora con vínculo vigente ve a su hijo o hija', () => {
    expect(puedeVerNino(ctx('cuidador'))).toEqual({ permitido: true })
  })

  it('sin vínculo nadie ve nada, aunque tenga consentimiento', () => {
    expect(puedeVerNino(ctx('terapeuta', { vinculo: null, consentimientos: [consentimiento('terapeuta')] }))).toEqual({ permitido: false, motivo: 'sin_vinculo' })
    expect(puedeVerNino(ctx('cuidador', { vinculo: { vigente: false, esRepresentante: true } }))).toMatchObject({ permitido: false })
  })

  it('administración nunca ve datos clínicos individuales', () => {
    expect(puedeVerNino(ctx('admin'))).toEqual({ permitido: false, motivo: 'rol_sin_acceso' })
  })

  it('una cuenta desactivada pierde el acceso', () => {
    expect(puedeVerNino(ctx('cuidador', { usuario: { id: 'u1', rol: 'cuidador', activo: false } }))).toEqual({ permitido: false, motivo: 'cuenta_inactiva' })
  })

  it.each([
    ['terapeuta', 'terapeuta'],
    ['docente', 'escuela'],
    ['salud', 'salud'],
  ] as const)('%s necesita un consentimiento de tipo %s a su nombre', (rol, actor) => {
    expect(puedeVerNino(ctx(rol))).toEqual({ permitido: false, motivo: 'sin_consentimiento' })
    expect(puedeVerNino(ctx(rol, { consentimientos: [consentimiento(actor)] }))).toEqual({ permitido: true })
    // De otro tipo o a nombre de otra persona no sirve.
    const otro = actor === 'salud' ? 'escuela' : 'salud'
    expect(puedeVerNino(ctx(rol, { consentimientos: [consentimiento(otro)] }))).toMatchObject({ permitido: false })
    expect(puedeVerNino(ctx(rol, { consentimientos: [consentimiento(actor, { usuarioId: 'otra' })] }))).toMatchObject({ permitido: false })
  })

  it('un consentimiento nunca otorgado no da acceso', () => {
    expect(puedeVerNino(ctx('salud', { consentimientos: [consentimiento('salud', { otorgadoEn: null })] }))).toEqual({ permitido: false, motivo: 'sin_consentimiento' })
  })

  it('la revocación corta el acceso de inmediato', () => {
    const r = puedeVerNino(ctx('docente', { consentimientos: [consentimiento('escuela', { revocadoEn: '2026-12-01T10:00:00Z' })] }))
    expect(r).toEqual({ permitido: false, motivo: 'revocado' })
  })

  it('un permiso vencido no da acceso; vence al terminar el día indicado', () => {
    expect(puedeVerNino(ctx('docente', { consentimientos: [consentimiento('escuela', { vigenteHasta: '2026-11-20' })] }))).toEqual({ permitido: false, motivo: 'vencido' })
    expect(puedeVerNino(ctx('docente', { consentimientos: [consentimiento('escuela', { vigenteHasta: HOY })] }))).toEqual({ permitido: true })
  })
})

describe('puedeGestionarConsentimientos (HU09)', () => {
  const cuidador = { id: 'u1', rol: 'cuidador' as const, activo: true }
  it('solo el representante legal vinculado', () => {
    expect(puedeGestionarConsentimientos({ usuario: cuidador, vinculo: { vigente: true, esRepresentante: true } })).toBe(true)
    expect(puedeGestionarConsentimientos({ usuario: cuidador, vinculo: { vigente: true, esRepresentante: false } })).toBe(false)
    expect(puedeGestionarConsentimientos({ usuario: cuidador, vinculo: { vigente: false, esRepresentante: true } })).toBe(false)
    expect(puedeGestionarConsentimientos({ usuario: { ...cuidador, rol: 'terapeuta' }, vinculo: { vigente: true, esRepresentante: true } })).toBe(false)
  })
})
