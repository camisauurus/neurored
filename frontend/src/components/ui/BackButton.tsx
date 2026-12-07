import { Link } from 'react-router'
import { ChevronLeft } from 'lucide-react'
import { cx } from '@/lib/cx'

/**
 * Volver: círculo blanco de 40 px con flecha en celular (A03, B06) y enlace
 * "‹ Volver" en escritorio. Siempre a una ruta fija, no al historial, para que
 * funcione igual al entrar desde un enlace directo.
 */
export function BackButton({
  to,
  onClick,
  desde = 'md',
  className,
}: {
  to: string
  onClick?: () => void
  /** Ancho desde el que se muestra como enlace de texto ("nunca": siempre círculo, como en Terapeuta). */
  desde?: 'md' | 'lg' | 'nunca'
  className?: string
}) {
  return (
    <Link
      to={to}
      onClick={onClick}
      className={cx(
        'inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-ink',
        desde === 'md' && 'md:size-auto md:gap-1 md:bg-transparent md:text-[13px] md:font-bold',
        desde === 'lg' && 'lg:size-auto lg:gap-1 lg:bg-transparent lg:text-[13px] lg:font-bold',
        className,
      )}
    >
      <ChevronLeft className={cx('size-5', desde === 'md' && 'md:size-4', desde === 'lg' && 'lg:size-4')} strokeWidth={2} aria-hidden />
      <span className={cx('sr-only', desde === 'md' && 'md:not-sr-only', desde === 'lg' && 'lg:not-sr-only')}>Volver</span>
    </Link>
  )
}
