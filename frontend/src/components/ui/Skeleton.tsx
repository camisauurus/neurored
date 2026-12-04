import { cx } from '@/lib/cx'

/** Tarjetas grises mientras carga (B03). Las barras son decorativas; el texto "Cargando…" es el que se anuncia. */
export function SkeletonCards({ lineas = [3, 4, 2] }: { lineas?: number[] }) {
  const anchos = ['w-full', 'w-[85%]', 'w-[60%]', 'w-[90%]']
  return (
    <div className="flex flex-col gap-3">
      <div aria-hidden className="flex flex-col gap-3">
        {lineas.map((n, i) => (
          <div key={i} className="flex flex-col gap-2.5 rounded-card bg-white p-4">
            {Array.from({ length: n }, (_, j) => (
              <span key={j} className={cx('h-3 animate-pulse rounded-full bg-track', anchos[j % anchos.length])} />
            ))}
          </div>
        ))}
      </div>
      <p role="status" className="mt-2 text-center text-[14px] text-muted">
        Cargando…
      </p>
    </div>
  )
}
