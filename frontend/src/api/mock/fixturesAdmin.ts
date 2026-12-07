import type { Disciplina } from '../types'

/**
 * Indicadores agregados de la fundación para administración (F01–F03). Son cifras
 * ficticias que ya vienen sumadas desde el backend: administración nunca recibe
 * nombres ni registros individuales. Los grupos con menos de 5 casos se suman en
 * "Otras disciplinas" para no identificar a ninguna familia.
 */

export type PeriodoImpacto = 'mes' | 'trimestre' | 'anio'

export interface Kpis {
  familias: number
  /** Tareas con resultado registrado, en %. */
  tareasPct: number
  /** Cambio en la comprensión del proceso que reporta la familia (escala de 1 a 5). */
  comprension: number
  /** Objetivos con avance en la escala GAS, en %. */
  gasPct: number
  /** Carga del cuidado que reporta la familia. */
  carga: 'Sin aumento' | 'Aumentó' | 'Disminuyó'
  /** Planes coordinados con la escuela o salud, en %. */
  planesCoordinadosPct: number
}

export interface DatosPeriodo {
  kpis: Kpis
  /** Tareas con resultado registrado por mes, del más antiguo al más reciente (5 o 12 meses). */
  serie: number[]
  porDisciplina: Record<Disciplina, { familias: number; kpis: Kpis }>
}

const k = (familias: number, tareasPct: number, comprension: number, gasPct: number, planes = 70): Kpis => ({
  familias,
  tareasPct,
  comprension,
  gasPct,
  carga: 'Sin aumento',
  planesCoordinadosPct: planes,
})

export const META_TAREAS_PCT = 50
export const MINIMO_GRUPO = 5

export const impactoFicticio: Record<PeriodoImpacto, DatosPeriodo> = {
  mes: {
    kpis: k(42, 58, 0.8, 63, 71),
    serie: [31, 39, 44, 51, 58],
    porDisciplina: {
      terapia_ocupacional: { familias: 18, kpis: k(18, 64, 0.9, 64, 78) },
      fonoaudiologia: { familias: 11, kpis: k(11, 55, 0.7, 60, 64) },
      psicologia: { familias: 8, kpis: k(8, 52, 0.8, 59, 75) },
      equinoterapia: { familias: 2, kpis: k(2, 50, 0.5, 50) },
      psicopedagogia: { familias: 2, kpis: k(2, 45, 0.5, 50) },
      neurociencias: { familias: 1, kpis: k(1, 40, 1, 100) },
    },
  },
  trimestre: {
    kpis: k(45, 51, 0.7, 58, 68),
    serie: [31, 39, 44, 51, 58],
    porDisciplina: {
      terapia_ocupacional: { familias: 19, kpis: k(19, 57, 0.8, 61, 74) },
      fonoaudiologia: { familias: 12, kpis: k(12, 49, 0.6, 55, 62) },
      psicologia: { familias: 9, kpis: k(9, 47, 0.7, 56, 70) },
      equinoterapia: { familias: 2, kpis: k(2, 44, 0.5, 50) },
      psicopedagogia: { familias: 2, kpis: k(2, 41, 0.5, 50) },
      neurociencias: { familias: 1, kpis: k(1, 38, 1, 100) },
    },
  },
  anio: {
    kpis: k(61, 44, 0.6, 52, 60),
    serie: [12, 15, 19, 22, 24, 27, 31, 31, 39, 44, 51, 58],
    porDisciplina: {
      terapia_ocupacional: { familias: 24, kpis: k(24, 49, 0.7, 55, 66) },
      fonoaudiologia: { familias: 15, kpis: k(15, 42, 0.5, 50, 58) },
      psicologia: { familias: 11, kpis: k(11, 41, 0.6, 51, 62) },
      equinoterapia: { familias: 5, kpis: k(5, 40, 0.4, 47, 40) },
      psicopedagogia: { familias: 4, kpis: k(4, 38, 0.5, 50) },
      neurociencias: { familias: 2, kpis: k(2, 35, 0.5, 50) },
    },
  },
}
