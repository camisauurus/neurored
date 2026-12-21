import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type AccionAlerta, type DatosDocumento, type DatosSesion, type Notificaciones, type TipoFuente } from '@/api/client'
import type { BorradorFamilia, MotivoRechazo } from '@/api/types'

/** Consultas de la terapeuta. Todas cuelgan de "terapeuta" para invalidarlas juntas tras un cambio. */
const k = {
  todo: ['terapeuta'] as const,
  pendientes: ['terapeuta', 'pendientes'] as const,
  ninos: ['terapeuta', 'ninos'] as const,
  ficha: (id: string) => ['terapeuta', 'ficha', id] as const,
  registros: (id: string) => ['terapeuta', 'registros', id] as const,
  historial: (id: string) => ['terapeuta', 'historial', id] as const,
  documentos: (id: string) => ['terapeuta', 'documentos', id] as const,
  fuentes: (id: string) => ['terapeuta', 'fuentes', id] as const,
  propuesta: (id: string) => ['terapeuta', 'propuesta', id] as const,
  traduccion: (id: string) => ['terapeuta', 'traduccion', id] as const,
  orientacion: (id: string) => ['terapeuta', 'orientacion', id] as const,
  alertas: ['terapeuta', 'alertas'] as const,
  alerta: (id: string) => ['terapeuta', 'alerta', id] as const,
  cuenta: ['terapeuta', 'cuenta'] as const,
}

const t = api.terapeuta

export const usePendientes = () => useQuery({ queryKey: k.pendientes, queryFn: t.pendientes })
export const useNinos = () => useQuery({ queryKey: k.ninos, queryFn: t.ninos })
export const useFicha = (id: string) => useQuery({ queryKey: k.ficha(id), queryFn: () => t.ficha(id) })
export const useRegistros = (id: string) => useQuery({ queryKey: k.registros(id), queryFn: () => t.registros(id) })
export const useHistorial = (id: string) => useQuery({ queryKey: k.historial(id), queryFn: () => t.historial(id) })
export const useDocumentos = (id: string) => useQuery({ queryKey: k.documentos(id), queryFn: () => t.documentos(id) })
export const useFuentes = (id: string) => useQuery({ queryKey: k.fuentes(id), queryFn: () => t.fuentesDisponibles(id) })
export const usePropuesta = (id: string) => useQuery({ queryKey: k.propuesta(id), queryFn: () => t.propuesta(id) })
export const useTraduccion = (id: string) => useQuery({ queryKey: k.traduccion(id), queryFn: () => t.traduccion(id) })
export const useOrientacion = (id: string) => useQuery({ queryKey: k.orientacion(id), queryFn: () => t.orientacion(id) })
export const useAlertas = () => useQuery({ queryKey: k.alertas, queryFn: t.alertas })
export const useAlerta = (id: string) => useQuery({ queryKey: k.alerta(id), queryFn: () => t.alerta(id) })
export const useCuentaTerapeuta = () => useQuery({ queryKey: k.cuenta, queryFn: t.cuenta })

/** Mutación que, al terminar bien, refresca todo lo de la terapeuta (pendientes, fichas, contadores). */
function useCambio<A, R>(fn: (a: A) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: k.todo }) })
}

export const useCambiarLimite = (ninoId: string) => useCambio((n: number) => t.cambiarLimite(ninoId, n))
export const useSubirDocumento = (ninoId: string) => useCambio((d: DatosDocumento) => t.subirDocumento(ninoId, d))
export const useRegistrarSesion = (ninoId: string) => useCambio((d: DatosSesion) => t.registrarSesion(ninoId, d))
export const usePedirPropuesta = (ninoId: string) =>
  useCambio((d: { pregunta: string; fuentes: TipoFuente[]; signal?: AbortSignal }) =>
    t.pedirPropuesta(ninoId, { pregunta: d.pregunta, fuentes: d.fuentes }, d.signal),
  )
export const useAprobarPropuesta = () => useCambio((id: string) => t.aprobarPropuesta(id))
export const useRechazarPropuesta = (id: string) =>
  useCambio((d: { motivo: MotivoRechazo; comentario?: string }) => t.rechazarPropuesta(id, d))
export const useAprobarTraduccion = () => useCambio((id: string) => t.aprobarTraduccion(id))
export const useEditarTraduccion = (id: string) => useCambio((b: BorradorFamilia) => t.editarTraduccion(id, b))
export const useOtraVersionTraduccion = () => useCambio((id: string) => t.otraVersionTraduccion(id))
export const useAprobarOrientacion = () => useCambio((id: string) => t.aprobarOrientacion(id))
export const useEditarOrientacion = (id: string) =>
  useCambio((d: { titulo: string; descripcion: string; queObservar: string }) => t.editarOrientacion(id, d))
export const useOtraVersionOrientacion = () => useCambio((id: string) => t.otraVersionOrientacion(id))
export const useResolverAlerta = (id: string) => useCambio((a: AccionAlerta) => t.resolverAlerta(id, a))
export const useGuardarNotificaciones = () => useCambio((n: Notificaciones) => t.guardarNotificaciones(n))
