import type * as M from '../mock/terapeuta'
import type { MotivoRechazo, Nino, Propuesta, Registro } from '../types'
import { descargarArchivo, get, post, seg, subirArchivo } from './cliente'

/** Servicios de la terapeuta (C01–C20) sobre `/api/terapeuta`. Mismas firmas que `../mock/terapeuta`. */

const T = '/api/terapeuta'
type R<F extends (...a: never[]) => unknown> = Awaited<ReturnType<F>>

export const pendientes = () => get<R<typeof M.pendientes>>(`${T}/pendientes`)
export const ninos = () => get<R<typeof M.ninos>>(`${T}/ninos`)
export const ficha = (ninoId: string) => get<R<typeof M.ficha>>(`${T}/ninos/${seg(ninoId)}/ficha`)
export const registros = (ninoId: string) => get<R<typeof M.registros>>(`${T}/ninos/${seg(ninoId)}/registros`)
export const historial = (ninoId: string) => get<R<typeof M.historial>>(`${T}/ninos/${seg(ninoId)}/historial`)
export const cambiarLimite = (ninoId: string, limite: number) => post(`${T}/ninos/${seg(ninoId)}/limite`, { limite })
export const registrarSesion = (ninoId: string, datos: M.DatosSesion) => post<Registro>(`${T}/ninos/${seg(ninoId)}/sesiones`, datos)
export const fuentesDisponibles = (ninoId: string) => get<{ nino: Nino; conteo: Record<M.TipoFuente, number> }>(`${T}/ninos/${seg(ninoId)}/fuentes`)
export const pedirPropuesta = (ninoId: string, datos: { pregunta: string; fuentes: M.TipoFuente[] }, signal?: AbortSignal) =>
  post<Propuesta>(`${T}/ninos/${seg(ninoId)}/propuestas`, datos, signal)
export const propuesta = (id: string) => get<R<typeof M.propuesta>>(`${T}/propuestas/${seg(id)}`)
export const aprobarPropuesta = (id: string) => post<{ traduccionId: string }>(`${T}/propuestas/${seg(id)}/aprobar`)
export const rechazarPropuesta = (id: string, datos: { motivo: MotivoRechazo; comentario?: string }) => post(`${T}/propuestas/${seg(id)}/rechazar`, datos)
export const traduccion = (id: string) => get<M.DetalleTraduccion>(`${T}/traducciones/${seg(id)}`)
export const aprobarTraduccion = (id: string) => post<M.Publicacion>(`${T}/traducciones/${seg(id)}/aprobar`)
export const editarTraduccion = (id: string, texto: Parameters<typeof M.editarTraduccion>[1]) => post(`${T}/traducciones/${seg(id)}/editar`, texto)
export const otraVersionTraduccion = (id: string) => post(`${T}/traducciones/${seg(id)}/otra-version`)
export const orientacion = (id: string) => get<R<typeof M.orientacion>>(`${T}/orientaciones/${seg(id)}`)
export const aprobarOrientacion = (id: string) => post(`${T}/orientaciones/${seg(id)}/aprobar`)
export const editarOrientacion = (id: string, texto: { titulo: string; descripcion: string; queObservar: string }) =>
  post(`${T}/orientaciones/${seg(id)}/editar`, texto)
export const otraVersionOrientacion = (id: string) => post(`${T}/orientaciones/${seg(id)}/otra-version`)
export const alertas = () => get<R<typeof M.alertas>>(`${T}/alertas`)
export const alerta = (id: string) => get<M.DetalleAlerta>(`${T}/alertas/${seg(id)}`)
export const resolverAlerta = (id: string, accion: M.AccionAlerta) => post(`${T}/alertas/${seg(id)}/resolver`, { accion })
export const documentos = (ninoId: string) => get<R<typeof M.documentos>>(`${T}/ninos/${seg(ninoId)}/documentos`)
export const subirDocumento = (ninoId: string, datos: M.DatosDocumento) =>
  subirArchivo<M.Documento>(`${T}/ninos/${seg(ninoId)}/documentos`, datos.archivo, 'application/pdf', {
    'x-documento-titulo': encodeURIComponent(datos.titulo),
    'x-documento-nombre': encodeURIComponent(datos.nombre),
  })
export const descargarDocumento = (id: string) => descargarArchivo(`${T}/documentos/${seg(id)}/archivo`)
export const cuenta = () => get<R<typeof M.cuenta>>(`${T}/cuenta`)
export const guardarNotificaciones = (n: M.Notificaciones) => post(`${T}/notificaciones`, n)
