import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type DatosTerapeuta, type PeriodoImpacto } from '@/api/client'
import type { Disciplina } from '@/api/types'

/** Consultas de administración. Todas cuelgan de "admin" para invalidarlas juntas. */
const k = {
  todo: ['admin'] as const,
  impacto: (p: PeriodoImpacto) => ['admin', 'impacto', p] as const,
  grupo: (id: string, p: PeriodoImpacto) => ['admin', 'grupo', id, p] as const,
  reporte: ['admin', 'reporte'] as const,
  equipo: ['admin', 'equipo'] as const,
  cuentaEquipo: (id: string) => ['admin', 'equipo', id] as const,
  cuenta: ['admin', 'cuenta'] as const,
}

const a = api.admin

export const useImpacto = (p: PeriodoImpacto) => useQuery({ queryKey: k.impacto(p), queryFn: () => a.impacto(p), placeholderData: (prev) => prev })
export const useImpactoGrupo = (id: string, p: PeriodoImpacto) =>
  useQuery({ queryKey: k.grupo(id, p), queryFn: () => a.impactoDisciplina(id, p), placeholderData: (prev) => prev })
export const useReporte = () => useQuery({ queryKey: k.reporte, queryFn: a.reporte })
export const useEquipo = () => useQuery({ queryKey: k.equipo, queryFn: a.equipo })
export const useCuentaEquipo = (id: string) => useQuery({ queryKey: k.cuentaEquipo(id), queryFn: () => a.cuentaEquipo(id) })
export const useCuentaAdmin = () => useQuery({ queryKey: k.cuenta, queryFn: a.cuenta })

function useCambio<A, R>(fn: (x: A) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: k.todo }) })
}

export const useCrearTerapeuta = () => useCambio((d: DatosTerapeuta) => a.crearTerapeuta(d))
export const useCambiarDisciplina = (id: string) => useCambio((d: Disciplina) => a.cambiarDisciplina(id, d))
export const useCambiarEstado = (id: string) => useCambio((activo: boolean) => a.cambiarEstado(id, activo))
