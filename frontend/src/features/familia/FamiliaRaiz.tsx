import { useEffect } from 'react'
import { Outlet } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { enviarPendientes } from './pendientes'

/** Raíz de las rutas de la familia: envía los registros guardados sin conexión cuando vuelve la red. */
export function FamiliaRaiz() {
  const qc = useQueryClient()
  useEffect(() => {
    async function sincronizar() {
      if ((await enviarPendientes()) > 0) qc.invalidateQueries({ queryKey: ['familia'] })
    }
    void sincronizar()
    window.addEventListener('online', sincronizar)
    return () => window.removeEventListener('online', sincronizar)
  }, [qc])
  return <Outlet />
}
