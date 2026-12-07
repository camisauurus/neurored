import type { ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { BookOpen, ChevronRight, Search } from 'lucide-react'
import type { OpinionCapsula } from '@/api/types'
import ilustracionUrl from '@/assets/ilustracion-movimiento.svg'
import { Eyebrow } from '@/components/ui/Card'
import { Chip } from '@/components/ui/Chip'
import { ListRow } from '@/components/ui/ListRow'
import { SkeletonCards } from '@/components/ui/Skeleton'
import { cx } from '@/lib/cx'
import { EncabezadoFamilia, ErrorCarga, IconoDe, TerminoBoton } from './comunes'
import { useCapsula, useCapsulas, useGlosario, useOpinarCapsula } from './consultas'
import { familiaDe } from './textos'

/** B13 — Aprender: cápsulas breves y acceso al glosario (Figma 4:4305 / 10:16961). */
export function AprenderPage() {
  const { data, isPending, error, refetch } = useCapsulas()
  return (
    <div className="md:max-w-[720px]">
      <EncabezadoFamilia eyebrow={data ? familiaDe(data.nino.inicial) : ' '} title="Aprender">
        {data && <>Contenidos breves sobre lo que trabajamos con {data.nino.inicial}, revisados por el equipo.</>}
      </EncabezadoFamilia>
      {isPending ? (
        <SkeletonCards lineas={[4, 2, 2]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <>
          {data.recomendada && (
            <Link to={`/familia/aprender/${data.recomendada.id}`} className="block rounded-card bg-white p-4 hover:bg-white/70">
              <img src={ilustracionUrl} alt="" width={320} height={170} className="h-[120px] w-full rounded-control object-cover md:h-[170px]" />
              <Eyebrow className="mt-3">Recomendada · {data.recomendada.duracionMin} min</Eyebrow>
              <span className="mt-0.5 block text-[18px] leading-snug font-bold">{data.recomendada.titulo}</span>
            </Link>
          )}
          {data.otras.length > 0 && (
            <Seccion titulo="Más cápsulas">
              {data.otras.map((c) => (
                <ListRow
                  key={c.id}
                  to={`/familia/aprender/${c.id}`}
                  icon={<IconoDe icono={c.icono} />}
                  title={c.titulo}
                  detail={`${c.duracionMin} min · ${c.disciplinaNombre}`}
                  chip={c.vista ? <Chip tone="success">Vista</Chip> : undefined}
                />
              ))}
            </Seccion>
          )}
          <Seccion titulo="Mi glosario">
            <ListRow
              to="/familia/glosario"
              icon={<BookOpen className="size-5" strokeWidth={1.8} aria-hidden />}
              title="Palabras guardadas"
              detail={`${data.terminosGuardados} ${data.terminosGuardados === 1 ? 'término' : 'términos'} de los informes de ${data.nino.inicial}`}
            />
          </Seccion>
        </>
      )}
    </div>
  )
}

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="mt-5">
      <Eyebrow className="mb-2">
        <span role="heading" aria-level={2}>
          {titulo}
        </span>
      </Eyebrow>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  )
}

const OPINIONES: { valor: OpinionCapsula; texto: string }[] = [
  { valor: 'si', texto: 'Sí' },
  { valor: 'a_medias', texto: 'A medias' },
  { valor: 'no', texto: 'No' },
]

/** B14 — Cápsula (Figma 4:3698 / 10:16857). */
export function CapsulaPage() {
  const { id = '' } = useParams()
  const { data, isPending, error, refetch } = useCapsula(id)
  const opinar = useOpinarCapsula(id)
  const elegida = opinar.variables ?? data?.opinion ?? null

  return (
    <div className="md:max-w-[720px]">
      <EncabezadoFamilia back="/familia/aprender" eyebrow={data ? `${data.capsula.duracionMin} minutos de lectura` : ' '} title="Cápsula" />
      {isPending ? (
        <SkeletonCards lineas={[4, 4]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <article>
          {data.capsula.icono === 'movimiento' && (
            <img src={ilustracionUrl} alt="" width={320} height={170} className="h-[170px] w-full rounded-card object-cover md:h-[240px]" />
          )}
          <h2 className="mt-4 text-[26px] leading-tight font-bold">{data.capsula.titulo}</h2>
          <div className="mt-2 flex flex-col gap-2 text-[16px] leading-[1.45]">
            {data.capsula.parrafos.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
          <fieldset className="mt-5 rounded-card bg-primary-soft p-4">
            <legend className="float-left mb-3 w-full text-[16px] font-bold">¿Le sirvió esta cápsula?</legend>
            <div className="clear-both grid grid-cols-3 gap-2">
              {OPINIONES.map((o) => (
                <button
                  key={o.valor}
                  type="button"
                  aria-pressed={elegida === o.valor}
                  disabled={opinar.isPending}
                  onClick={() => opinar.mutate(o.valor)}
                  className={cx(
                    'min-h-11 rounded-control text-[15px] font-bold transition-colors',
                    elegida === o.valor ? 'bg-primary text-white' : 'bg-white text-primary-strong hover:bg-white/70',
                  )}
                >
                  {o.texto}
                </button>
              ))}
            </div>
            {opinar.isSuccess && (
              <p role="status" className="mt-3 text-[13px] text-muted">
                Gracias, su respuesta ayuda al equipo a elegir los próximos contenidos.
              </p>
            )}
            {opinar.isError && (
              <p role="alert" className="mt-3 text-[13px] text-danger">
                No pudimos guardar su respuesta. Intente de nuevo.
              </p>
            )}
          </fieldset>
          <p className="mt-4 text-[12px] text-muted">
            {/* La firma puede terminar en punto ("T.O. Daniela M."): no se agrega otro. */}
            Revisada por {data.revisadaPor}
            {data.revisadaPor.endsWith('.') ? '' : '.'}
          </p>
        </article>
      )}
    </div>
  )
}

const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

/** B15 — Mi glosario, con búsqueda (Figma 4:3768 / 10:17172). */
export function GlosarioPage() {
  const { data, isPending, error, refetch } = useGlosario()
  const [params, setParams] = useSearchParams()
  // La búsqueda vive en la URL: así también la aplica el buscador del encabezado estando ya en esta página.
  const q = params.get('q') ?? ''
  const lista = data?.guardados.filter((t) => normalizar(`${t.termino} ${t.corta}`).includes(normalizar(q.trim()))) ?? []

  return (
    <div className="md:max-w-[720px]">
      <EncabezadoFamilia back="/familia/aprender" eyebrow={data ? familiaDe(data.nino.inicial) : ' '} title="Mi glosario" />
      <div className="mb-4 flex flex-col gap-1">
        <label htmlFor="buscar-glosario" className="text-[13px] font-bold">
          Buscar
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted" aria-hidden />
          <input
            id="buscar-glosario"
            type="search"
            value={q}
            onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })}
            placeholder="Buscar una palabra"
            className="h-[52px] w-full rounded-control border-[1.2px] border-field bg-white pr-4 pl-12 text-[15px] placeholder:text-subtle focus:border-primary focus:ring-2 focus:ring-primary/25 focus:outline-none"
          />
        </div>
      </div>
      {isPending ? (
        <SkeletonCards lineas={[2, 2, 2]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : data.guardados.length === 0 ? (
        <p className="rounded-card bg-white p-4 text-[15px] text-muted">
          Aún no guarda palabras. Toque una palabra en un informe y elija "Guardar en mi glosario".
        </p>
      ) : lista.length === 0 ? (
        <p role="status" className="rounded-card bg-white p-4 text-[15px] text-muted">
          No encontramos "{q.trim()}" en su glosario.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {lista.map((t) => (
            <li key={t.id}>
              <TerminoBoton id={t.id} variante="fila">
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-bold">{t.termino}</span>
                  <span className="block text-[13px] leading-snug text-muted">{t.corta}</span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
              </TerminoBoton>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
