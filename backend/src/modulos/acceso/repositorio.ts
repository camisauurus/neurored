import { ConfirmarYLanzar, type Cliente } from '../../db.ts'
import { ApiError } from '../../errores.ts'
import { auditar } from '../auditoria/auditoria.ts'
import { hoyLocal } from '../auth/usuarios.ts'
import { puedeVerNino, type ConsentimientoDato, type Rol, type VinculoDato } from './politica.ts'

export interface Actor {
  id: string
  rol: Rol
  activo: boolean
}

/**
 * Comprueba en cada petición rol + vínculo + consentimiento con el niño o niña del recurso.
 * Debe llamarse dentro de `comoUsuario`: las lecturas ya pasan por la seguridad a nivel de fila,
 * que solo deja ver los vínculos y consentimientos propios.
 *
 * Un niño o niña inexistente y uno ajeno responden igual ("sin permiso"): no se revela si existe.
 * Cada denegación queda en auditoría (Informe 2, PS-01).
 */
export async function exigirAccesoNino(c: Cliente, actor: Actor, ninoId: string, recurso: string): Promise<void> {
  const v = await c.query<{ vigente: boolean; es_representante: boolean }>(
    'SELECT vigente, es_representante FROM vinculo WHERE usuario_id = $1 AND nino_id = $2',
    [actor.id, ninoId],
  )
  const cs = await c.query<{ actor: ConsentimientoDato['actor']; usuario_id: string | null; otorgado_en: Date | null; revocado_en: Date | null; vigente_hasta: string | null }>(
    `SELECT actor, usuario_id, otorgado_en, revocado_en, to_char(vigente_hasta, 'YYYY-MM-DD') AS vigente_hasta
     FROM consentimiento WHERE nino_id = $1 AND usuario_id = $2`,
    [ninoId, actor.id],
  )
  const fila = v.rows[0]
  const vinculo: VinculoDato | null = fila ? { vigente: fila.vigente, esRepresentante: fila.es_representante } : null
  const decision = puedeVerNino({
    usuario: actor,
    vinculo,
    consentimientos: cs.rows.map((x) => ({
      actor: x.actor,
      usuarioId: x.usuario_id,
      otorgadoEn: x.otorgado_en?.toISOString() ?? null,
      revocadoEn: x.revocado_en?.toISOString() ?? null,
      vigenteHasta: x.vigente_hasta,
    })),
    hoy: hoyLocal(),
  })
  if (!decision.permitido) {
    await registrarDenegacion(c, actor.id, recurso, decision.motivo, vinculo ? ninoId : null)
    throw new ConfirmarYLanzar(new ApiError('sin_permiso'))
  }
}

/** Deja la denegación en auditoría y la confirma aunque la petición responda con error. */
export async function registrarDenegacion(c: Cliente, actorId: string, recurso: string, motivo: string, ninoId: string | null): Promise<void> {
  await auditar(c, { actorId, accion: 'acceso.denegado', recurso, ninoId, detalle: { motivo } })
}
