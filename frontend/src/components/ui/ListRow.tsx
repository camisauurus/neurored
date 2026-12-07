import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ChevronRight } from 'lucide-react'
import { IconTile } from './misc'

/**
 * Fila de lista en tarjeta blanca con ícono, título, detalle, etiqueta opcional
 * y flecha (B04 tareas, B13 cápsulas, B16 ayuda, B19 mi cuenta).
 */
export function ListRow({
  to,
  icon,
  title,
  detail,
  chip,
  iconTone = 'info',
  aside,
}: {
  to: string
  icon: ReactNode
  title: ReactNode
  detail?: ReactNode
  chip?: ReactNode
  iconTone?: 'info' | 'danger'
  /** Texto a la derecha en escritorio (C01: "hoy 11:30", "24/11"). */
  aside?: ReactNode
}) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3 rounded-card bg-white px-[14px] py-[14px] transition-colors hover:bg-white/70"
    >
      <span className="self-start pt-0.5">
        <IconTile tone={iconTone}>{icon}</IconTile>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] leading-snug font-bold text-ink">{title}</span>
        {detail && <span className="block text-[13px] leading-snug text-muted">{detail}</span>}
        {chip && <span className="mt-1.5 block">{chip}</span>}
      </span>
      {aside && <span className="hidden shrink-0 text-[13px] font-bold text-muted md:block">{aside}</span>}
      <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
    </Link>
  )
}
