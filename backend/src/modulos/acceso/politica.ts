/**
 * Política de acceso a los datos de un niño o niña (Informe 2, "Matriz de roles").
 * Lógica pura, sin base de datos: la misma regla está en SQL (`nr_puede_ver_nino`) como
 * segunda barrera. Todo lo que no se permite explícitamente se deniega.
 */

export type Rol = 'cuidador' | 'terapeuta' | 'docente' | 'salud' | 'admin'
export type ActorConsentimiento = 'terapeuta' | 'escuela' | 'salud'

export interface VinculoDato {
  vigente: boolean
  esRepresentante: boolean
}

export interface ConsentimientoDato {
  actor: ActorConsentimiento
  usuarioId: string | null
  otorgadoEn: string | null
  revocadoEn: string | null
  /** "AAAA-MM-DD"; sin fecha, no vence. */
  vigenteHasta: string | null
}

export interface ContextoAcceso {
  usuario: { id: string; rol: Rol; activo: boolean }
  vinculo: VinculoDato | null
  consentimientos: ConsentimientoDato[]
  /** "AAAA-MM-DD". */
  hoy: string
}

export type MotivoDenegacion = 'cuenta_inactiva' | 'sin_vinculo' | 'sin_consentimiento' | 'revocado' | 'vencido' | 'rol_sin_acceso'

export type Decision = { permitido: true } | { permitido: false; motivo: MotivoDenegacion }

/** Qué consentimiento necesita cada rol profesional. Cuidador y admin no usan consentimiento. */
export const ACTOR_DE_ROL: Partial<Record<Rol, ActorConsentimiento>> = {
  terapeuta: 'terapeuta',
  docente: 'escuela',
  salud: 'salud',
}

const denegar = (motivo: MotivoDenegacion): Decision => ({ permitido: false, motivo })

export function puedeVerNino(ctx: ContextoAcceso): Decision {
  const { usuario, vinculo, consentimientos, hoy } = ctx
  if (!usuario.activo) return denegar('cuenta_inactiva')
  // Administración rinde cuentas con datos agregados: nunca ve registros clínicos individuales.
  if (usuario.rol === 'admin') return denegar('rol_sin_acceso')
  if (!vinculo?.vigente) return denegar('sin_vinculo')
  if (usuario.rol === 'cuidador') return { permitido: true }

  const actor = ACTOR_DE_ROL[usuario.rol]
  if (!actor) return denegar('rol_sin_acceso')
  const propios = consentimientos.filter((c) => c.actor === actor && c.usuarioId === usuario.id && c.otorgadoEn)
  if (propios.length === 0) return denegar('sin_consentimiento')
  const vigente = propios.find((c) => !c.revocadoEn && (!c.vigenteHasta || c.vigenteHasta >= hoy))
  if (vigente) return { permitido: true }
  return denegar(propios.some((c) => c.revocadoEn) ? 'revocado' : 'vencido')
}

/** Solo el representante legal vinculado administra los consentimientos (HU09). */
export function puedeGestionarConsentimientos(ctx: Pick<ContextoAcceso, 'usuario' | 'vinculo'>): boolean {
  return ctx.usuario.activo && ctx.usuario.rol === 'cuidador' && !!ctx.vinculo?.vigente && ctx.vinculo.esRepresentante
}
