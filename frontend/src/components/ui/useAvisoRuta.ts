import { useCallback, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'

/**
 * Mensaje que una pantalla deja para la siguiente al navegar (`navigate(to, { state: { aviso } })`),
 * por ejemplo "Sesión guardada" al volver a la ficha (C08). Se muestra una sola vez.
 */
export function useAvisoRuta() {
  const location = useLocation()
  const navigate = useNavigate()
  const inicial = (location.state as { aviso?: string } | null)?.aviso ?? null
  const [aviso, setAviso] = useState<string | null>(inicial)
  const [visto, setVisto] = useState(inicial)
  if (inicial && inicial !== visto) {
    setVisto(inicial)
    setAviso(inicial)
  }
  const cerrar = useCallback(() => {
    setAviso(null)
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null })
  }, [navigate, location.pathname, location.search])
  return [aviso, cerrar] as const
}
