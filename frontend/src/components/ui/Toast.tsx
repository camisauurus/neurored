import { useEffect } from 'react'
import { CircleCheck } from 'lucide-react'

/** Aviso oscuro que aparece sobre el menú inferior y se va solo (C08: "Sesión guardada en el plan de T."). */
export function Toast({ mensaje, onCerrar }: { mensaje: string | null; onCerrar: () => void }) {
  useEffect(() => {
    if (!mensaje) return
    const t = setTimeout(onCerrar, 5000)
    return () => clearTimeout(t)
  }, [mensaje, onCerrar])

  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-5 bottom-24 z-30 flex justify-center md:bottom-8 md:left-60">
      {mensaje && (
        <p className="pointer-events-auto flex max-w-[440px] items-center gap-3 rounded-control bg-ink px-4 py-3 text-[15px] font-bold text-white shadow-lg">
          <CircleCheck className="size-6 shrink-0 fill-success text-ink" strokeWidth={2} aria-hidden />
          {mensaje}
        </p>
      )}
    </div>
  )
}
