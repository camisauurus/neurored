import type * as M from '../mock/salud'
import { get, post, seg } from './cliente'

/** Servicios de salud (E01–E07) sobre `/api/salud`. Mismas firmas que `../mock/salud`. */

const S = '/api/salud'

export const pacientes = () => get<Awaited<ReturnType<typeof M.pacientes>>>(`${S}/pacientes`)
export const evolucion = (ninoId: string, periodo: M.PeriodoEvolucion = '30') =>
  get<M.Evolucion>(`${S}/pacientes/${seg(ninoId)}/evolucion?periodo=${encodeURIComponent(periodo)}`)
export const registrarIndicacion = (ninoId: string, d: M.DatosIndicacion) => post<M.ResultadoIndicacion>(`${S}/pacientes/${seg(ninoId)}/indicaciones`, d)
export const indicaciones = () => get<M.FilaIndicacion[]>(`${S}/indicaciones`)
export const cuenta = () => get<Awaited<ReturnType<typeof M.cuenta>>>(`${S}/cuenta`)
export const guardarNotificaciones = (n: { revision: boolean }) => post(`${S}/notificaciones`, n)
