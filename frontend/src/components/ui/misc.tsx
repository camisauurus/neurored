import type { ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { cx } from '@/lib/cx'
import logoUrl from '@/assets/logo.svg'

/** Logo de NeuroRed (vectores del Figma). */
export function Logo({ size = 24, className }: { size?: number; className?: string }) {
  return <img src={logoUrl} alt="" width={size} height={size} className={className} />
}

/** Logo con el nombre: barra lateral de escritorio (md) e inicio de sesión en celular (lg, A01). */
export function Wordmark({ size = 'md' }: { size?: 'md' | 'lg' }) {
  return (
    <span className="flex items-center gap-2">
      <Logo size={size === 'lg' ? 32 : 30} />
      <span className={cx('font-bold text-ink', size === 'lg' ? 'text-[22px]' : 'text-[19.8px]')}>
        Neuro<span className="text-primary">Red</span>
      </span>
    </span>
  )
}

export function Avatar({ initials, tone = 'soft', size = 36 }: { initials: string; tone?: 'soft' | 'solid'; size?: number }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full font-bold',
        size >= 44 ? 'text-[13px]' : 'text-[12px]',
        tone === 'soft' ? 'bg-primary-soft text-primary-strong' : 'bg-primary text-white',
      )}
    >
      {initials}
    </span>
  )
}

/** Cuadro de ícono de 36 px de las listas (C01). */
export function IconTile({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'danger' }) {
  return (
    <span
      aria-hidden
      className={cx(
        'inline-flex size-9 shrink-0 items-center justify-center rounded-[10px]',
        tone === 'info' ? 'bg-primary-soft text-primary-strong' : 'bg-danger-soft text-danger',
      )}
    >
      {children}
    </span>
  )
}

/** Círculo de 64 px con ícono de los mensajes de Acceso y Estados (A03–A05, G01–G03). */
export function IconoCirculo({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'pending' | 'success' }) {
  return (
    <span
      aria-hidden
      className={cx(
        'inline-flex size-16 shrink-0 items-center justify-center rounded-full',
        tone === 'info' && 'bg-primary-soft text-primary',
        tone === 'pending' && 'bg-pending-soft text-pending',
        tone === 'success' && 'bg-success-soft text-success-strong',
      )}
    >
      {children}
    </span>
  )
}

export function Spinner({ label = 'Cargando' }: { label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-muted">
      <LoaderCircle className="size-5 animate-spin" aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  )
}

export function EmptyState({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-card bg-white px-6 py-10 text-center">
      {icon && <span className="text-primary">{icon}</span>}
      <h2 className="text-lg font-bold text-ink">{title}</h2>
      {children && <div className="text-sm text-muted">{children}</div>}
    </div>
  )
}
