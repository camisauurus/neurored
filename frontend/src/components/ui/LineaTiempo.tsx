import type { ReactNode } from 'react'
import { cx } from '@/lib/cx'

export interface HitoLinea {
  id: string
  /** Línea superior en mayúsculas: "HOY 08:10 · HOGAR". */
  cuando: string
  titulo: ReactNode
  detalle?: ReactNode
}

/** Línea de tiempo vertical con puntos (C01 escritorio, C05, C06). El primer punto va relleno. */
export function LineaTiempo({ hitos, className }: { hitos: HitoLinea[]; className?: string }) {
  return (
    <ol className={cx('flex flex-col', className)}>
      {hitos.map((h, i) => (
        <li key={h.id} className="relative pb-4 pl-6 last:pb-0">
          {i < hitos.length - 1 && <span aria-hidden className="absolute top-4 bottom-0 left-[6px] w-px bg-[#c5cfdb]" />}
          <span
            aria-hidden
            className={cx(
              'absolute top-[3px] left-0 size-[13px] rounded-full border-2 border-primary',
              i === 0 ? 'bg-primary' : 'bg-white',
            )}
          />
          <p className="text-[11px] font-bold tracking-wide text-muted uppercase">{h.cuando}</p>
          <p className="text-[15px] leading-snug font-bold text-ink">{h.titulo}</p>
          {h.detalle && <p className="text-[14px] leading-snug text-muted">{h.detalle}</p>}
        </li>
      ))}
    </ol>
  )
}
