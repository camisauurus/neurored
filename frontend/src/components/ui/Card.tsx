import type { HTMLAttributes } from 'react'
import { cx } from '@/lib/cx'

type Tone = 'white' | 'soft'

/** Tarjeta base: blanca (contenido) o azul suave (lo destacado, como "Tarea de hoy"). Radio 20 px como en el Figma. */
export function Card({
  tone = 'white',
  className,
  ...props
}: { tone?: Tone } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cx('rounded-card p-4', tone === 'white' ? 'bg-white' : 'bg-primary-soft', className)}
      {...props}
    />
  )
}

/** Etiqueta pequeña en mayúsculas sobre los títulos de tarjeta ("TAREA DE HOY"). */
export function Eyebrow({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cx('text-[11px] font-bold uppercase tracking-wide text-muted', className)} {...props} />
}
