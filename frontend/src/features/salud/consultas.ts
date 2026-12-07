import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type DatosIndicacion, type PeriodoEvolucion } from '@/api/client'

/** Consultas de la profesional de salud. Todas cuelgan de "salud" para invalidarlas juntas. */
const k = {
  todo: ['salud'] as const,
  pacientes: ['salud', 'pacientes'] as const,
  evolucion: (id: string, p: PeriodoEvolucion) => ['salud', 'evolucion', id, p] as const,
  indicaciones: ['salud', 'indicaciones'] as const,
  cuenta: ['salud', 'cuenta'] as const,
}

const s = api.salud

export const usePacientes = () => useQuery({ queryKey: k.pacientes, queryFn: s.pacientes })
export const useEvolucion = (id: string, periodo: PeriodoEvolucion) =>
  useQuery({ queryKey: k.evolucion(id, periodo), queryFn: () => s.evolucion(id, periodo), placeholderData: (prev) => prev })
export const useIndicaciones = () => useQuery({ queryKey: k.indicaciones, queryFn: s.indicaciones })
export const useCuentaSalud = () => useQuery({ queryKey: k.cuenta, queryFn: s.cuenta })

function useCambio<A, R>(fn: (a: A) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: k.todo }) })
}

export const useRegistrarIndicacion = (ninoId: string) => useCambio((d: DatosIndicacion) => s.registrarIndicacion(ninoId, d))
export const useGuardarAvisosSalud = () => useCambio((n: { revision: boolean }) => s.guardarNotificaciones(n))
