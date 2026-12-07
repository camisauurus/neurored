interface ProgressBarProps {
  value: number
  max: number
  /** Texto accesible, por ejemplo "Avance del objetivo". */
  label: string
}

/** Barra de avance del objetivo (B01): pista gris de 12 px, relleno verde con degradado y un punto blanco al final. */
export function ProgressBar({ value, max, label }: ProgressBarProps) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className="relative h-3 w-full overflow-hidden rounded-full bg-track"
    >
      <div
        className="relative h-full rounded-full bg-linear-to-r from-[#3c8d63] to-success-strong"
        style={{ width: `${pct}%` }}
      >
        {pct > 0 && <span className="absolute top-1/2 right-[2.5px] size-[7px] -translate-y-1/2 rounded-full bg-white" />}
      </div>
    </div>
  )
}
