import { useState, type FormEvent, type ReactNode } from 'react'
import { CORREO_FUNDACION } from '@/app/contacto'
import { Aviso } from '@/components/ui/Aviso'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ErrorCarga } from '@/components/ui/ErrorCarga'
import { ListRow } from '@/components/ui/ListRow'
import { SkeletonCards } from '@/components/ui/Skeleton'
import { useCerrarSesion } from '@/features/auth/useCerrarSesion'

/** Partes de "Mi cuenta" que comparten docente, salud y administración (D08, E07, F07). */

export interface OpcionCuenta {
  to: string
  icono: ReactNode
  titulo: string
  detalle: string
  chip?: ReactNode
}

export function ListaCuenta({ opciones }: { opciones: OpcionCuenta[] }) {
  const cerrarSesion = useCerrarSesion()
  return (
    <>
      <ul className="flex flex-col gap-3">
        {opciones.map((o) => (
          <li key={o.to}>
            <ListRow to={o.to} icon={o.icono} title={o.titulo} detail={o.detalle} chip={o.chip} />
          </li>
        ))}
      </ul>
      <Button variant="secondary" block className="mt-8 md:max-w-[360px]" onClick={cerrarSesion}>
        Cerrar sesión
      </Button>
    </>
  )
}

/** Datos de la cuenta en una tarjeta; los cambios los hace administración. */
export function DatosCuenta({ filas, pieAdmin = true }: { filas: [string, ReactNode][]; pieAdmin?: boolean }) {
  return (
    <>
      <Card>
        <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-[15px]">
          {filas.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted">{k}</dt>
              <dd className="font-bold break-all">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
      {pieAdmin && (
        <p className="mt-4 text-[14px] leading-[1.5] text-muted">
          Para cambiar sus datos, escriba a administración de la fundación:{' '}
          <a href={`mailto:${CORREO_FUNDACION}`} className="font-bold text-primary-strong underline underline-offset-2">
            {CORREO_FUNDACION}
          </a>
          .
        </p>
      )}
    </>
  )
}

export interface OpcionAviso<K extends string> {
  id: K
  titulo: string
  detalle: string
}

/** Formulario de avisos por correo con casillas. */
export function FormAvisos<K extends string>({
  opciones,
  valores,
  guardar,
}: {
  opciones: OpcionAviso<K>[]
  valores: Record<K, boolean>
  guardar: (v: Record<K, boolean>) => Promise<void>
}) {
  const [estado, setEstado] = useState<'listo' | 'guardando' | 'guardado' | 'error'>('listo')

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const v = Object.fromEntries(opciones.map((o) => [o.id, f.has(o.id)])) as Record<K, boolean>
    setEstado('guardando')
    try {
      await guardar(v)
      setEstado('guardado')
    } catch {
      setEstado('error')
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      {opciones.map((o) => (
        <label key={o.id} className="flex cursor-pointer items-start gap-3 rounded-card bg-white p-4">
          <input
            type="checkbox"
            name={o.id}
            defaultChecked={valores[o.id]}
            onChange={() => setEstado('listo')}
            className="mt-0.5 size-5 shrink-0 accent-primary"
          />
          <span>
            <span className="block text-[16px] font-bold">{o.titulo}</span>
            <span className="block text-[14px] text-muted">{o.detalle}</span>
          </span>
        </label>
      ))}
      {estado === 'error' && <Aviso tono="error">No pudimos guardar. Revise su conexión e intente de nuevo.</Aviso>}
      {estado === 'guardado' && <Aviso tono="exito">Guardamos sus preferencias.</Aviso>}
      <Button type="submit" block disabled={estado === 'guardando'}>
        {estado === 'guardando' ? 'Guardando…' : 'Guardar'}
      </Button>
    </form>
  )
}

/** Carga, error o contenido, con el mismo esqueleto en todas las pantallas de cuenta. */
export function Cargando<T>({
  q,
  lineas = [2, 2],
  children,
}: {
  q: { data: T | undefined; isPending: boolean; error: unknown; refetch: () => unknown }
  lineas?: number[]
  children: (data: T) => ReactNode
}) {
  if (q.isPending) return <SkeletonCards lineas={lineas} />
  if (q.error || q.data === undefined) return <ErrorCarga error={q.error} reintentar={() => void q.refetch()} />
  return <>{children(q.data)}</>
}
