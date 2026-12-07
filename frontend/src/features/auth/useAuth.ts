import { createContext, useContext } from 'react'
import type { Usuario } from '@/api/types'

export interface AuthState {
  /** Usuario con sesión completa (verificó los 2 pasos si su rol lo exige). */
  usuario: Usuario | null
  /** Usuario que ingresó su clave y espera el código de 2 pasos. */
  pendiente2Pasos: Usuario | null
  /** Con la API real, mientras se comprueba si la cookie de renovación recupera la sesión. */
  cargando: boolean
  iniciarSesion: (email: string, clave: string) => Promise<{ requiere2Pasos: boolean; usuario: Usuario }>
  verificarCodigo: (codigo: string) => Promise<Usuario>
  cerrarSesion: () => void
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return ctx
}

/** Usuario con sesión; solo para pantallas protegidas por <RequireRole>. */
export function useUsuario(): Usuario {
  const { usuario } = useAuth()
  if (!usuario) throw new Error('Pantalla protegida sin sesión')
  return usuario
}
