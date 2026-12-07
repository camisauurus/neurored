import type { FormEvent, ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { Bell, Search } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Eyebrow } from '@/components/ui/Card'
import { Avatar } from '@/components/ui/misc'
import { useUsuario } from '@/features/auth/useAuth'
import { cx } from '@/lib/cx'
import { usePendientes } from './consultas'

function AvatarTerapeuta() {
  const usuario = useUsuario()
  return (
    <Link to="/terapeuta/cuenta" className="rounded-full">
      <span className="sr-only">Mi cuenta</span>
      <Avatar initials={usuario.iniciales} tone="solid" size={44} />
    </Link>
  )
}

/** Campana de escritorio (C01): lleva a Alertas y marca si hay alguna abierta. */
function Campana() {
  const { data } = usePendientes()
  const abiertas = data?.contadores.alertas ?? 0
  return (
    <Link
      to="/terapeuta/alertas"
      aria-label={abiertas ? `Alertas: ${abiertas} abiertas` : 'Alertas'}
      className="relative flex size-11 items-center justify-center rounded-full bg-white text-ink hover:bg-primary-soft"
    >
      <Bell className="size-5" strokeWidth={1.8} aria-hidden />
      {abiertas > 0 && <span aria-hidden className="absolute top-2.5 right-3 size-2 rounded-full bg-danger" />}
    </Link>
  )
}

/** Búsqueda de escritorio (C01): busca entre los niños y niñas vinculados por código o inicial. */
function BuscarNinos() {
  const navigate = useNavigate()
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const q = String(new FormData(e.currentTarget).get('q') ?? '').trim()
    navigate(q ? `/terapeuta/ninos?q=${encodeURIComponent(q)}` : '/terapeuta/ninos')
  }
  return (
    <form role="search" onSubmit={onSubmit} className="relative">
      <label htmlFor="buscar-terapeuta" className="sr-only">
        Buscar niño o niña por código o inicial
      </label>
      <Search className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted" aria-hidden />
      <input
        id="buscar-terapeuta"
        name="q"
        type="search"
        placeholder="Buscar"
        className="h-11 w-[200px] rounded-full border-[1.2px] border-transparent bg-white pr-4 pl-11 text-[14px] placeholder:text-subtle focus:border-primary focus:outline-none lg:w-[260px]"
      />
    </form>
  )
}

/** Encabezado de la terapeuta: logo o volver y avatar en celular; búsqueda, campana y avatar en escritorio. */
export function EncabezadoTerapeuta({
  eyebrow,
  title,
  back,
  children,
}: {
  eyebrow?: ReactNode
  title: ReactNode
  back?: string
  children?: ReactNode
}) {
  return (
    <PageHeader
      eyebrow={eyebrow}
      title={title}
      back={back}
      backEscritorio="circulo"
      mobileActions={<AvatarTerapeuta />}
      desktopActions={
        <>
          <BuscarNinos />
          <Campana />
          <AvatarTerapeuta />
        </>
      }
    >
      {children}
    </PageHeader>
  )
}

/** Título de sección en mayúsculas grises ("POR REVISAR", "ESTRATEGIAS ACTIVAS"). */
export function TituloSeccion({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return (
    <Eyebrow className={cx('mb-2', className)}>
      <span role="heading" aria-level={2} id={id}>
        {children}
      </span>
    </Eyebrow>
  )
}
