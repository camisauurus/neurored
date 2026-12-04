import { NavLink } from 'react-router'
import { cx } from '@/lib/cx'

const caja = 'flex rounded-full bg-white p-1'
const boton = 'flex min-h-11 flex-1 items-center justify-center rounded-full px-4 text-[14px] font-bold transition-colors md:flex-none'
const activo = 'bg-primary text-white'
const inactivo = 'text-muted hover:text-ink'

/** Pestañas de sección como enlaces (C04–C06: Plan, Registros, Historial). */
export function SegmentosEnlace({ etiqueta, items }: { etiqueta: string; items: { to: string; label: string; end?: boolean }[] }) {
  return (
    <nav aria-label={etiqueta} className={cx(caja, 'md:inline-flex')}>
      {items.map((it) => (
        <NavLink key={it.to} to={it.to} end={it.end} replace className={({ isActive }) => cx(boton, isActive ? activo : inactivo)}>
          {it.label}
        </NavLink>
      ))}
    </nav>
  )
}

/** Pestañas dentro de la misma pantalla (C13–C14: Versión clara / Original). */
export function SegmentosTabs<T extends string>({
  etiqueta,
  items,
  activo: actual,
  onCambiar,
  idPanel,
  className,
}: {
  etiqueta: string
  items: { id: T; label: string }[]
  activo: T
  onCambiar: (id: T) => void
  /** Prefijo de los id de los paneles: `${idPanel}-${id}`. */
  idPanel: string
  className?: string
}) {
  return (
    <div role="tablist" aria-label={etiqueta} className={cx(caja, className)}>
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          role="tab"
          id={`${idPanel}-tab-${it.id}`}
          aria-selected={it.id === actual}
          aria-controls={`${idPanel}-${it.id}`}
          onClick={() => onCambiar(it.id)}
          className={cx(boton, it.id === actual ? activo : inactivo)}
        >
          {it.label}
        </button>
      ))}
    </div>
  )
}
