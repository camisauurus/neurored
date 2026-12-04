import { useCallback } from 'react'
import { Outlet, ScrollRestoration, useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { AuthProvider } from '@/features/auth/AuthProvider'

/** Raíz de la app: da la sesión a todas las rutas y lleva a A05 si vence por inactividad. */
export function RootLayout() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const onInactividad = useCallback(() => {
    qc.clear()
    return navigate('/sesion-cerrada', { replace: true })
  }, [navigate, qc])
  return (
    <AuthProvider onInactividad={onInactividad}>
      <Outlet />
      {/* Cada pantalla nueva parte arriba; "volver" recupera la posición anterior. */}
      <ScrollRestoration />
    </AuthProvider>
  )
}
