import { cx } from '@/lib/cx'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dangerSoft'
export type ButtonSize = 'lg' | 'md' | 'sm'

export interface ButtonStyleProps {
  variant?: ButtonVariant
  size?: ButtonSize
  block?: boolean
}

const base =
  'inline-flex items-center justify-center gap-2 font-bold text-center transition-colors disabled:cursor-not-allowed disabled:opacity-60'

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-white hover:bg-primary-strong',
  secondary: 'bg-primary-soft text-primary-strong hover:bg-[color-mix(in_oklab,var(--color-primary-soft),var(--color-primary)_8%)]',
  ghost: 'bg-white text-primary-strong hover:bg-primary-soft',
  danger: 'bg-danger text-white hover:bg-[#912018]',
  /** "Rechazar" (C11): rojo suave, para no competir con "Aprobar". */
  dangerSoft: 'bg-danger-soft text-danger hover:bg-[#fbdcd8]',
}

// Alturas del Figma: 50 px (acción principal), 44 px (secundaria), 32 px (píldora "Ayuda").
const sizes: Record<ButtonSize, string> = {
  lg: 'min-h-[50px] rounded-control px-5 text-[15px]',
  md: 'min-h-11 rounded-control px-4 text-[15px]',
  sm: 'min-h-8 rounded-full px-3 text-[13px]',
}

export function buttonClass({ variant = 'primary', size = 'lg', block }: ButtonStyleProps, className?: string) {
  return cx(base, variants[variant], sizes[size], block && 'w-full', className)
}
