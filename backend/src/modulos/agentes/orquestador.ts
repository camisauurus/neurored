/**
 * Agente Orquestador (HU08): revisa si una indicación de salud puede chocar con una estrategia
 * activa del plan. Si es así, la terapeuta recibe una alerta y la familia no ve la indicación hasta
 * que ella la revise (C17–C18). El agente solo sugiere: nunca cambia el plan ni publica nada.
 *
 * Recibe la indicación y las estrategias activas (sin nombre ni datos del niño o niña).
 */

export type TipoIndicacion = 'medicacion' | 'control' | 'recomendacion'

export interface EstrategiaActiva {
  id: string
  disciplina: string
  titulo: string
  descripcion: string
}

export interface EntradaOrquestador {
  indicacion: { tipo: TipoIndicacion; detalle: string }
  estrategias: EstrategiaActiva[]
}

/** Posible conflicto con una de las estrategias recibidas, o null si no lo hay. */
export interface ConflictoDetectado {
  estrategiaId: string
  sugerencia: string
}

export interface AgenteOrquestador {
  revisar(entrada: EntradaOrquestador): Promise<ConflictoDetectado | null>
}

export const MAX_SUGERENCIA = 400
const SUGERENCIA = 'Revisar si conviene mover la estrategia a otro momento del día mientras se ajusta la indicación.'

/**
 * Versión simulada (sin modelo de lenguaje), la misma regla del frontend: una medicación, o una
 * recomendación que toca horarios o el sueño, puede chocar con una estrategia activa; se prefiere
 * la de terapia ocupacional.
 */
export const orquestadorSimulado: AgenteOrquestador = {
  async revisar({ indicacion, estrategias }) {
    if (indicacion.tipo === 'control') return null
    const toca = indicacion.tipo === 'medicacion' || /horario|mañana|tarde|sueñ|dorm|somnol|cansan/i.test(indicacion.detalle)
    if (!toca) return null
    const e = estrategias.find((x) => x.disciplina === 'terapia_ocupacional') ?? estrategias[0]
    return e ? { estrategiaId: e.id, sugerencia: SUGERENCIA } : null
  },
}
