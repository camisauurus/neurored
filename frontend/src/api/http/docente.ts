import type * as M from '../mock/docente'
import { get, post, seg } from './cliente'

/** Servicios del docente (D01–D08) sobre `/api/docente`. Mismas firmas que `../mock/docente`. */

const D = '/api/docente'

export const estudiantes = () => get<Awaited<ReturnType<typeof M.estudiantes>>>(`${D}/estudiantes`)
export const estudiante = (ninoId: string) => get<M.DetalleEstudiante>(`${D}/estudiantes/${seg(ninoId)}`)
export const registrarObservacion = (ninoId: string, datos: M.DatosObservacion) =>
  post<{ id: string; terapeuta: string | null }>(`${D}/estudiantes/${seg(ninoId)}/observaciones`, datos)
export const observaciones = () => get<M.ObservacionDocente[]>(`${D}/observaciones`)
export const cuenta = () => get<Awaited<ReturnType<typeof M.cuenta>>>(`${D}/cuenta`)
export const guardarNotificaciones = (n: { orientaciones: boolean }) => post(`${D}/notificaciones`, n)
