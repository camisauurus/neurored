import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type DatosObservacion } from '@/api/client'

/** Consultas del docente. Todas cuelgan de "docente" para invalidarlas juntas. */
const k = {
  todo: ['docente'] as const,
  estudiantes: ['docente', 'estudiantes'] as const,
  estudiante: (id: string) => ['docente', 'estudiante', id] as const,
  observaciones: ['docente', 'observaciones'] as const,
  cuenta: ['docente', 'cuenta'] as const,
}

const d = api.docente

export const useEstudiantes = () => useQuery({ queryKey: k.estudiantes, queryFn: d.estudiantes })
export const useObservaciones = () => useQuery({ queryKey: k.observaciones, queryFn: d.observaciones })
export const useCuentaDocente = () => useQuery({ queryKey: k.cuenta, queryFn: d.cuenta })

/** Abrir la orientación la marca como vista: al cargarla se refresca la lista (chip "Nueva"). */
export function useEstudiante(id: string) {
  const qc = useQueryClient()
  return useQuery({
    queryKey: k.estudiante(id),
    queryFn: async () => {
      const r = await d.estudiante(id)
      void qc.invalidateQueries({ queryKey: k.estudiantes })
      return r
    },
  })
}

function useCambio<A, R>(fn: (a: A) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: k.todo }) })
}

export const useRegistrarObservacion = (ninoId: string) => useCambio((datos: DatosObservacion) => d.registrarObservacion(ninoId, datos))
export const useGuardarAvisosDocente = () => useCambio((n: { orientaciones: boolean }) => d.guardarNotificaciones(n))
