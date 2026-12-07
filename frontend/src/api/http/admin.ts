import type * as M from '../mock/admin'
import type { Disciplina } from '../types'
import { get, post, seg } from './cliente'
import type { Servicios } from './servicios'

/**
 * Administración (F01–F07) sobre `/api/admin`. Mismas firmas que `../mock/admin`. Los indicadores
 * llegan ya sumados desde la API (ningún grupo de menos de 5 familias trae cifras).
 */

const A = '/api/admin'

type R<K extends keyof Servicios<typeof M>> = Awaited<ReturnType<Servicios<typeof M>[K]>>

export const admin: Servicios<typeof M> = {
  impacto: (periodo: M.PeriodoImpacto = 'mes') => get<R<'impacto'>>(`${A}/impacto?periodo=${seg(periodo)}`),
  impactoDisciplina: (id: string, periodo: M.PeriodoImpacto = 'mes') =>
    get<R<'impactoDisciplina'>>(`${A}/impacto/${seg(id)}?periodo=${seg(periodo)}`),
  reporte: () => get<R<'reporte'>>(`${A}/reporte`),
  equipo: () => get<R<'equipo'>>(`${A}/equipo`),
  cuentaEquipo: (id: string) => get<R<'cuentaEquipo'>>(`${A}/equipo/${seg(id)}`),
  crearTerapeuta: (d: M.DatosTerapeuta) => post<R<'crearTerapeuta'>>(`${A}/equipo`, d),
  cambiarDisciplina: (id: string, disciplina: Disciplina) => post(`${A}/equipo/${seg(id)}/disciplina`, { disciplina }),
  cambiarEstado: (id: string, activo: boolean) => post(`${A}/equipo/${seg(id)}/estado`, { activo }),
  cuenta: () => get<R<'cuenta'>>(`${A}/cuenta`),
}
