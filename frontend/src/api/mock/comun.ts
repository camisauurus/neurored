import { ApiError } from '../errors'
import type { Consentimiento, Rol, Usuario } from '../types'
import { ahoraISO, hoyISO } from '@/lib/fechas'
import { usuarioActual } from './sesion'
import { leer, type MockDb } from './store'

/** Utilidades compartidas por los servicios de docente, salud y administración. */

/** Usuario en sesión con el rol pedido; si no, "sin permiso" (deny by default, RNF03). */
export function exigirRol(rol: Rol): Usuario {
  const u = usuarioActual()
  if (u.rol !== rol) throw new ApiError('sin_permiso')
  return u
}

export function usuarioPorId(id: string, db: MockDb = leer()): Usuario | undefined {
  return db.usuarios.find((u) => u.id === id)
}

/** Estado del permiso de la familia para un profesional externo (escuela o salud). */
export type EstadoAcceso = { acceso: true; hasta?: string } | { acceso: false; motivo: 'vencido' | 'revocado'; fecha: string }

/**
 * Permiso vigente del representante legal: vínculo activo y consentimiento otorgado,
 * sin revocar y dentro de su vigencia. Sin consentimiento alguno devuelve null
 * (la persona ni siquiera ve que el niño o niña existe).
 */
export function accesoExterno(usuarioId: string, ninoId: string, actor: 'escuela' | 'salud', db: MockDb = leer()): EstadoAcceso | null {
  if (!db.vinculos.some((v) => v.usuarioId === usuarioId && v.ninoId === ninoId && v.vigente)) return null
  const c: Consentimiento | undefined = db.consentimientos.find(
    (x) => x.ninoId === ninoId && x.actor === actor && x.usuarioId === usuarioId && x.otorgadoEn,
  )
  if (!c) return null
  if (c.revocadoEn) return { acceso: false, motivo: 'revocado', fecha: c.revocadoEn.slice(0, 10) }
  if (c.vigenteHasta && c.vigenteHasta < hoyISO()) return { acceso: false, motivo: 'vencido', fecha: c.vigenteHasta }
  return { acceso: true, hasta: c.vigenteHasta }
}

/** Niños y niñas que el profesional puede ver ahora. */
export function idsConAcceso(usuarioId: string, actor: 'escuela' | 'salud', db: MockDb = leer()): string[] {
  return db.vinculos
    .filter((v) => v.usuarioId === usuarioId && v.vigente)
    .map((v) => v.ninoId)
    .filter((id) => accesoExterno(usuarioId, id, actor, db)?.acceso === true)
}

/** Terapeutas con vínculo y consentimiento vigente para el niño o niña. */
export function terapeutasDe(ninoId: string, db: MockDb = leer()): Usuario[] {
  return db.vinculos
    .filter((v) => v.ninoId === ninoId && v.vigente)
    .map((v) => usuarioPorId(v.usuarioId, db))
    .filter((u): u is Usuario => !!u && u.rol === 'terapeuta' && u.activo !== false)
    .filter((u) =>
      db.consentimientos.some((c) => c.ninoId === ninoId && c.actor === 'terapeuta' && c.usuarioId === u.id && c.otorgadoEn && !c.revocadoEn),
    )
}

/** Deja el cambio en el historial de la ficha (C06). */
export function registrarEvento(db: MockDb, ninoId: string, autor: string, accion: string, detalle?: string) {
  db.historial.push({ id: `h-${Date.now()}-${db.historial.length}`, ninoId, fecha: ahoraISO(), autor, accion, detalle })
}

/** Preferencias de aviso por usuario (D08, E07). */
export function preferencias(db: MockDb, usuarioId: string, porOmision: Record<string, boolean>): Record<string, boolean> {
  return { ...porOmision, ...(db.preferencias[usuarioId] ?? {}) }
}
