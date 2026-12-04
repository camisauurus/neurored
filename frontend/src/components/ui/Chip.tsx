import type { HTMLAttributes } from 'react'
import { cx } from '@/lib/cx'

export type ChipTone = 'success' | 'pending' | 'danger' | 'info' | 'neutral'

const tones: Record<ChipTone, string> = {
  success: 'bg-success-soft text-success-strong',
  pending: 'bg-pending-soft text-pending',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-primary-soft text-primary-strong',
  neutral: 'bg-track text-muted',
}

/** Etiqueta de estado ("Pendiente", "Urgente", "Aprobado 24/11"). 22 px de alto, texto 11 px en negrita. */
export function Chip({ tone = 'info', className, ...props }: { tone?: ChipTone } & HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cx(
        'inline-flex h-[22px] items-center rounded-full px-[11px] text-[11px] font-bold whitespace-nowrap',
        tones[tone],
        className,
      )}
      {...props}
    />
  )
}
