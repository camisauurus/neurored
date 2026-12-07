import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, usarMocks } from '@/api/client'
import { leer } from '@/api/mock/store'
import type { Usuario } from '@/api/types'
import { AuthContext } from './useAuth'

/**
 * Sesión del usuario. En modo de datos ficticios vive en sessionStorage. Con la API real
 * (`VITE_USE_MOCKS=false`) no se guarda nada en el navegador: el token de acceso corto vive en
 * memoria (`api/http/cliente.ts`) y, al recargar, la cookie de renovación HttpOnly recupera la
 * sesión (Informe 2). Mientras se comprueba, `cargando` es verdadero.
 */

const KEY = 'neurored:sesion'
export const INACTIVIDAD_MS = 15 * 60 * 1000 // RNF02

interface SesionGuardada {
  usuarioId: string
  verificado: boolean
}

function leerSesion(): { usuario: Usuario | null; pendiente: Usuario | null } {
  if (!usarMocks) return { usuario: null, pendiente: null }
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return { usuario: null, pendiente: null }
    const s = JSON.parse(raw) as SesionGuardada
    const u = leer().usuarios.find((x) => x.id === s.usuarioId) ?? null
    return s.verificado ? { usuario: u, pendiente: null } : { usuario: null, pendiente: u }
  } catch {
    return { usuario: null, pendiente: null }
  }
}

function guardarSesion(s: SesionGuardada | null) {
  if (!usarMocks) return
  if (s) sessionStorage.setItem(KEY, JSON.stringify(s))
  else sessionStorage.removeItem(KEY)
}

export function AuthProvider({ children, onInactividad }: { children: ReactNode; onInactividad?: () => void | Promise<void> }) {
  const [inicial] = useState(leerSesion)
  const [usuario, setUsuario] = useState<Usuario | null>(inicial.usuario)
  const [pendiente2Pasos, setPendiente] = useState<Usuario | null>(inicial.pendiente)
  const [cargando, setCargando] = useState(!usarMocks)

  // API real: al abrir la app, la cookie de renovación recupera la sesión.
  useEffect(() => {
    if (usarMocks) return
    let vigente = true
    api.auth
      .restaurarSesion()
      .then((u) => {
        if (vigente && u) setUsuario(u)
      })
      .finally(() => vigente && setCargando(false))
    return () => {
      vigente = false
    }
  }, [])

  const iniciarSesion = useCallback(async (email: string, clave: string) => {
    const r = await api.auth.iniciarSesion(email, clave)
    if (r.requiere2Pasos) {
      setPendiente(r.usuario)
      guardarSesion({ usuarioId: r.usuario.id, verificado: false })
    } else {
      setUsuario(r.usuario)
      guardarSesion({ usuarioId: r.usuario.id, verificado: true })
    }
    return r
  }, [])

  const verificarCodigo = useCallback(
    async (codigo: string) => {
      if (!pendiente2Pasos) throw new Error('No hay un inicio de sesión pendiente')
      await api.auth.verificarCodigo(codigo)
      const u = pendiente2Pasos
      setUsuario(u)
      setPendiente(null)
      guardarSesion({ usuarioId: u.id, verificado: true })
      return u
    },
    [pendiente2Pasos],
  )

  const cerrarSesion = useCallback(() => {
    setUsuario(null)
    setPendiente(null)
    guardarSesion(null)
    void api.auth.cerrarSesion()
  }, [])

  // Si la sesión ya no se puede renovar (venció o se revocó), se vuelve a "Ingresar".
  useEffect(
    () =>
      api.auth.alSesionExpirada(() => {
        setUsuario(null)
        setPendiente(null)
      }),
    [],
  )

  // Cierre por inactividad (RNF02): cualquier interacción reinicia el contador.
  useEffect(() => {
    if (!usuario) return
    let timer = window.setTimeout(expirar, INACTIVIDAD_MS)
    function expirar() {
      // Primero se navega a A05 y después se borra la sesión; al revés, la guardia
      // de la pantalla abierta alcanza a mandar a "Ingresar" y no se ve el aviso.
      void Promise.resolve(onInactividad?.()).finally(cerrarSesion)
    }
    function reiniciar() {
      window.clearTimeout(timer)
      timer = window.setTimeout(expirar, INACTIVIDAD_MS)
    }
    const eventos = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const
    eventos.forEach((e) => window.addEventListener(e, reiniciar, { passive: true }))
    return () => {
      window.clearTimeout(timer)
      eventos.forEach((e) => window.removeEventListener(e, reiniciar))
    }
  }, [usuario, cerrarSesion, onInactividad])

  const value = useMemo(
    () => ({ usuario, pendiente2Pasos, cargando, iniciarSesion, verificarCodigo, cerrarSesion }),
    [usuario, pendiente2Pasos, cargando, iniciarSesion, verificarCodigo, cerrarSesion],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
