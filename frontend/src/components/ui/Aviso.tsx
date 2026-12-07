import type { ReactNode } from 'react'
import { CircleCheck, Info, TriangleAlert } from 'lucide-react'
import { cx } from '@/lib/cx'

type Tono = 'info' | 'exito' | 'alerta' | 'error'

const estilos: Record<Tono, { caja: string; icono: string; Icono: typeof Info }> = {
  info: { caja: 'bg-primary-soft', icono: 'text-primary-strong', Icono: Info },
  exito: { caja: 'bg-success-soft', icono: 'text-success', Icono: CircleCheck },
  alerta: { caja: 'bg-pending-soft', icono: 'text-pending', Icono: TriangleAlert },
  error: { caja: 'bg-danger-soft', icono: 'text-danger', Icono: TriangleAlert },
}

/**
 * Caja de aviso con ícono: información (B04, B10), éxito (B17, B23),
 * advertencia (B18) y error (A02, B09). Los errores se anuncian al lector de pantalla.
 */
export function Aviso({
  tono = 'info',
  titulo,
  children,
  className,
}: {
  tono?: Tono
  titulo?: string
  children: ReactNode
  className?: string
}) {
  const { caja, icono, Icono } = estilos[tono]
  return (
    <div
      role={tono === 'error' ? 'alert' : tono === 'exito' ? 'status' : undefined}
      className={cx('flex gap-2.5 rounded-control px-4 py-3', caja, className)}
    >
      <Icono className={cx('mt-px size-5 shrink-0', icono)} strokeWidth={1.8} aria-hidden />
      <div className="text-[13px] leading-[1.45] text-ink md:text-[14px]">
        {titulo && <p className="text-[14px] font-bold">{titulo}</p>}
        {children}
      </div>
    </div>
  )
}
