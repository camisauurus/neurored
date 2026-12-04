import { Navigate } from 'react-router'
import { ApiError } from '@/api/client'
import { Aviso } from './Aviso'
import { Button } from './Button'

/** Error al cargar: sin permiso lleva a G02; lo demás muestra un aviso con "Reintentar". */
export function ErrorCarga({ error, reintentar }: { error: unknown; reintentar: () => void }) {
  if (error instanceof ApiError && error.codigo === 'sin_permiso') return <Navigate to="/sin-permiso" replace />
  const sinRed = error instanceof ApiError && error.codigo === 'sin_conexion'
  return (
    <div className="flex flex-col gap-3">
      <Aviso tono="error" titulo={sinRed ? 'Sin conexión' : 'No pudimos cargar esta información'}>
        {sinRed ? 'Revise su conexión a internet.' : 'Intente de nuevo en unos minutos.'}
      </Aviso>
      <Button block onClick={reintentar}>
        Reintentar
      </Button>
    </div>
  )
}
