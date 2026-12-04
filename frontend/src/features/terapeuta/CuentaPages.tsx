import { useState, type FormEvent } from 'react'
import { Bell, ShieldCheck, User } from 'lucide-react'
import type { Notificaciones } from '@/api/client'
import { CORREO_FUNDACION } from '@/app/contacto'
import { Aviso } from '@/components/ui/Aviso'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Chip } from '@/components/ui/Chip'
import { ErrorCarga } from '@/components/ui/ErrorCarga'
import { ListRow } from '@/components/ui/ListRow'
import { SkeletonCards } from '@/components/ui/Skeleton'
import { useCerrarSesion } from '@/features/auth/useCerrarSesion'
import { EncabezadoTerapeuta } from './comunes'
import { useCuentaTerapeuta, useGuardarNotificaciones } from './consultas'

function useEyebrow() {
  const { data } = useCuentaTerapeuta()
  return data ? [data.usuario.nombre, data.disciplinaNombre].filter(Boolean).join(' · ') : ' '
}

/** C20 — Mi cuenta de la terapeuta (Figma 9:15127 / 10:19759). */
export function CuentaTerapeutaPage() {
  const eyebrow = useEyebrow()
  const { data, isPending, error, refetch } = useCuentaTerapeuta()
  const cerrarSesion = useCerrarSesion()

  return (
    <div className="md:max-w-[720px]">
      <EncabezadoTerapeuta eyebrow={eyebrow} title="Mi cuenta" />
      {isPending ? (
        <SkeletonCards lineas={[2, 2, 2]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <ul className="flex flex-col gap-3">
          <li>
            <ListRow
              to="/terapeuta/cuenta/seguridad"
              icon={<ShieldCheck className="size-5" strokeWidth={1.8} />}
              title="Verificación en 2 pasos"
              detail={data.usuario.requiere2Pasos ? 'Activa · obligatoria para su rol' : 'Inactiva'}
              chip={data.usuario.requiere2Pasos ? <Chip tone="success">Activa</Chip> : <Chip tone="neutral">Inactiva</Chip>}
            />
          </li>
          <li>
            <ListRow
              to="/terapeuta/cuenta/notificaciones"
              icon={<Bell className="size-5" strokeWidth={1.8} />}
              title="Notificaciones"
              detail="Propuestas, alertas y registros del hogar"
            />
          </li>
          <li>
            <ListRow to="/terapeuta/cuenta/datos" icon={<User className="size-5" strokeWidth={1.8} />} title="Mis datos" detail="Correo y teléfono" />
          </li>
        </ul>
      )}
      <Button variant="secondary" block className="mt-8 md:max-w-[360px]" onClick={cerrarSesion}>
        Cerrar sesión
      </Button>
    </div>
  )
}

/** Verificación en 2 pasos (sin pantalla propia en el Figma; mismo estilo que Mi cuenta). */
export function SeguridadPage() {
  const eyebrow = useEyebrow()
  return (
    <div className="md:max-w-[560px]">
      <EncabezadoTerapeuta back="/terapeuta/cuenta" eyebrow={eyebrow} title="Verificación en 2 pasos" />
      <Aviso tono="exito" titulo="Activa">
        Cada vez que ingresa, además de su contraseña le pedimos un código de 6 dígitos. Es obligatoria para terapeutas porque usted ve
        información clínica.
      </Aviso>
      <Card className="mt-4 text-[15px] leading-[1.5]">
        <p className="font-bold">Si pierde su teléfono</p>
        <p className="mt-1">
          Ingrese con uno de sus códigos de respaldo y avise a administración de la fundación para registrar un teléfono nuevo:{' '}
          <a href={`mailto:${CORREO_FUNDACION}`} className="font-bold text-primary-strong underline underline-offset-2">
            {CORREO_FUNDACION}
          </a>
          .
        </p>
      </Card>
    </div>
  )
}

const OPCIONES: { id: keyof Notificaciones; titulo: string; detalle: string }[] = [
  { id: 'propuestas', titulo: 'Propuestas y traducciones', detalle: 'Cuando el Analista o el Traductor dejan algo para aprobar.' },
  { id: 'alertas', titulo: 'Alertas', detalle: 'Conflictos entre indicaciones y pedidos de ayuda de la familia.' },
  { id: 'registros', titulo: 'Registros del hogar', detalle: 'Cuando la familia marca el resultado de una tarea.' },
]

export function NotificacionesPage() {
  const eyebrow = useEyebrow()
  const { data, isPending, error, refetch } = useCuentaTerapeuta()
  const guardar = useGuardarNotificaciones()
  const [guardado, setGuardado] = useState(false)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setGuardado(false)
    try {
      await guardar.mutateAsync({ propuestas: f.has('propuestas'), alertas: f.has('alertas'), registros: f.has('registros') })
      setGuardado(true)
    } catch {
      // el aviso de error queda a la vista
    }
  }

  return (
    <div className="md:max-w-[560px]">
      <EncabezadoTerapeuta back="/terapeuta/cuenta" eyebrow={eyebrow} title="Notificaciones">
        Le avisamos por correo. Las alertas urgentes siempre le llegan.
      </EncabezadoTerapeuta>
      {isPending ? (
        <SkeletonCards lineas={[2, 2, 2]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          {OPCIONES.map((o) => (
            <label key={o.id} className="flex cursor-pointer items-start gap-3 rounded-card bg-white p-4">
              <input
                type="checkbox"
                name={o.id}
                defaultChecked={data.notificaciones[o.id]}
                onChange={() => setGuardado(false)}
                className="mt-0.5 size-5 shrink-0 accent-primary"
              />
              <span>
                <span className="block text-[16px] font-bold">{o.titulo}</span>
                <span className="block text-[14px] text-muted">{o.detalle}</span>
              </span>
            </label>
          ))}
          {guardar.isError && <Aviso tono="error">No pudimos guardar. Revise su conexión e intente de nuevo.</Aviso>}
          {guardado && <Aviso tono="exito">Guardamos sus preferencias.</Aviso>}
          <Button type="submit" block disabled={guardar.isPending}>
            {guardar.isPending ? 'Guardando…' : 'Guardar'}
          </Button>
        </form>
      )}
    </div>
  )
}

export function MisDatosPage() {
  const eyebrow = useEyebrow()
  const { data, isPending, error, refetch } = useCuentaTerapeuta()
  return (
    <div className="md:max-w-[560px]">
      <EncabezadoTerapeuta back="/terapeuta/cuenta" eyebrow={eyebrow} title="Mis datos" />
      {isPending ? (
        <SkeletonCards lineas={[2]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <>
          <Card>
            <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-[15px]">
              <dt className="text-muted">Nombre</dt>
              <dd className="font-bold">{data.usuario.nombre}</dd>
              <dt className="text-muted">Correo</dt>
              <dd className="font-bold break-all">{data.usuario.email}</dd>
              <dt className="text-muted">Teléfono</dt>
              <dd className="font-bold">{data.usuario.telefono ?? 'Sin teléfono registrado'}</dd>
            </dl>
          </Card>
          <p className="mt-4 text-[14px] leading-[1.5] text-muted">
            Para cambiar sus datos, escriba a administración de la fundación:{' '}
            <a href={`mailto:${CORREO_FUNDACION}`} className="font-bold text-primary-strong underline underline-offset-2">
              {CORREO_FUNDACION}
            </a>
            .
          </p>
        </>
      )}
    </div>
  )
}
