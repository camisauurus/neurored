import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cx } from '@/lib/cx'

/**
 * Ventana sobre la pantalla con <dialog> nativo (atrapa el foco y se cierra con Esc).
 * - "hoja": hoja inferior en celular (B11, glosario) y ventana centrada en escritorio.
 * - "centrado": confirmación centrada (B22, revocar permiso).
 */
export function Dialog({
  abierto,
  onCerrar,
  titulo,
  eyebrow,
  variante = 'hoja',
  children,
}: {
  abierto: boolean
  onCerrar: () => void
  titulo: string
  eyebrow?: string
  variante?: 'hoja' | 'centrado'
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const tituloId = useId()

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (abierto && !d.open) d.showModal?.()
    if (!abierto && d.open) d.close?.()
  }, [abierto])

  return (
    <dialog
      ref={ref}
      onClose={onCerrar}
      onClick={(e) => {
        if (e.target === ref.current) onCerrar() // toque fuera del contenido
      }}
      aria-labelledby={tituloId}
      className={cx(
        'm-0 max-h-[85dvh] w-full max-w-none overflow-y-auto bg-white p-0 text-ink backdrop:bg-ink/45',
        variante === 'hoja'
          ? 'mt-auto rounded-t-[24px] md:m-auto md:max-w-[440px] md:rounded-[24px]'
          : 'm-auto w-[calc(100%-40px)] max-w-[360px] rounded-[20px]',
      )}
    >
      {abierto && (
        <div className={cx('relative', variante === 'hoja' ? 'px-5 pt-3 pb-6' : 'p-5')}>
          {variante === 'hoja' && <span aria-hidden className="mx-auto mb-4 block h-1 w-10 rounded-full bg-track md:hidden" />}
          {variante === 'hoja' && (
            <button
              type="button"
              onClick={onCerrar}
              aria-label="Cerrar"
              className="absolute top-5 right-3 flex size-10 items-center justify-center rounded-full text-muted hover:bg-canvas"
            >
              <X className="size-5" aria-hidden />
            </button>
          )}
          {eyebrow && <p className="text-[11px] font-bold tracking-wide text-muted uppercase">{eyebrow}</p>}
          <h2 id={tituloId} className={cx('font-bold', variante === 'hoja' ? 'pr-10 text-[22px]' : 'text-[18px] leading-snug')}>
            {titulo}
          </h2>
          {children}
        </div>
      )}
    </dialog>
  )
}
