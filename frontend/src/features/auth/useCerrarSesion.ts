import { useCallback } from 'react'
import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from './useAuth'

/** Cierra la sesión y borra los datos en caché, para que otra persona en el mismo equipo no los vea. */
export function useCerrarSesion() {
  const { cerrarSesion } = useAuth()
  const qc = useQueryClient()
  const navigate = useNavigate()
  return useCallback(() => {
    cerrarSesion()
    qc.clear()
    navigate('/ingresar', { replace: true })
  }, [cerrarSesion, qc, navigate])
}
