import type { Cliente } from '../../db.ts'

/**
 * Huella de cada acción de usuarios y agentes (solo inserción; la tabla rechaza UPDATE y DELETE).
 * El detalle nunca lleva diagnósticos, medicación, claves ni tokens.
 */
export interface EventoAuditoria {
  actorId: string | null
  actorTipo?: 'usuario' | 'agente' | 'sistema'
  accion: string
  ninoId?: string | null
  recurso?: string
  detalle?: Record<string, unknown>
  ip?: string | null
}

export async function auditar(c: Cliente, e: EventoAuditoria): Promise<void> {
  await c.query(
    `INSERT INTO auditoria (actor_id, actor_tipo, accion, nino_id, recurso, detalle, ip)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [e.actorId, e.actorTipo ?? 'usuario', e.accion, e.ninoId ?? null, e.recurso ?? null, JSON.stringify(e.detalle ?? {}), ipValida(e.ip)],
  )
}

/** La columna es `inet`: una IP mal formada se guarda como nula en vez de hacer fallar la auditoría. */
function ipValida(ip: string | null | undefined): string | null {
  if (!ip) return null
  return /^[0-9a-fA-F:.]+$/.test(ip) ? ip : null
}
