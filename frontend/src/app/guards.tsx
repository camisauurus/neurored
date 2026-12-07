import { Navigate, Outlet, useLocation } from 'react-router'
import type { Rol } from '@/api/types'
import { useAuth } from '@/features/auth/useAuth'
import { ROLES } from './roles'

/**
 * Denegar por defecto (RNF03): sin sesión se va al inicio de sesión; con sesión
 * de otro perfil se muestra "Sin permiso" (G02). El backend vuelve a comprobar
 * rol, vínculo y consentimiento en cada ruta: esto solo ordena la interfaz.
 */
export function RequireRole({ rol }: { rol: Rol }) {
  const { usuario, cargando } = useAuth()
  const location = useLocation()
  if (cargando) return null
  if (!usuario) return <Navigate to="/ingresar" replace state={{ desde: location.pathname }} />
  if (usuario.rol !== rol) return <Navigate to="/sin-permiso" replace />
  return <Outlet />
}

/** "/" lleva a cada perfil directo a su panel. */
export function HomeRedirect() {
  const { usuario, cargando } = useAuth()
  if (cargando) return null
  return <Navigate to={usuario ? ROLES[usuario.rol].base : '/ingresar'} replace />
}
