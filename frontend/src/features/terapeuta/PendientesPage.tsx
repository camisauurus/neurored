import { Check, FileText, GraduationCap, House, Sparkles, TriangleAlert } from 'lucide-react'
import type { ItemActividad, ItemPendiente, ResumenPendientes, TipoPendiente } from '@/api/client'
import { ButtonLink } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { ErrorCarga } from '@/components/ui/ErrorCarga'
import { LineaTiempo } from '@/components/ui/LineaTiempo'
import { ListRow } from '@/components/ui/ListRow'
import { IconoCirculo, IconTile } from '@/components/ui/misc'
import { SkeletonCards } from '@/components/ui/Skeleton'
import { Toast } from '@/components/ui/Toast'
import { useAvisoRuta } from '@/components/ui/useAvisoRuta'
import { fmtCuando, fmtDiaFecha, hoyISO } from '@/lib/fechas'
import { EncabezadoTerapeuta, TituloSeccion } from './comunes'
import { usePendientes } from './consultas'

/** C01 — Pendientes de la terapeuta; C02 — todo al día. Figma 9:14133 / 10:17997 y 9:14268. */
export function PendientesPage() {
  const { data, isPending, error, refetch } = usePendientes()
  const [aviso, cerrarAviso] = useAvisoRuta()

  return (
    <>
      <EncabezadoTerapeuta eyebrow={data ? `${data.terapeuta} · ${fmtDiaFecha(hoyISO())}` : ' '} title="Pendientes" />
      {isPending ? (
        <SkeletonCards lineas={[2, 3, 3]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <Contenido data={data} />
      )}
      <Toast mensaje={aviso} onCerrar={cerrarAviso} />
    </>
  )
}

function Contenido({ data }: { data: ResumenPendientes }) {
  const { contadores: c, porRevisar, desdeHogarYEscuela } = data
  const alDia = porRevisar.length === 0

  return (
    <>
      {!alDia && (
        <ul aria-label="Resumen" className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
          <Contador n={c.propuestas} uno="Propuesta por revisar" varios="Propuestas por revisar" Icono={Sparkles} />
          <Contador n={c.traducciones} uno="Traducción por aprobar" varios="Traducciones por aprobar" Icono={FileText} />
          <Contador n={c.alertas} uno="Alerta abierta" varios="Alertas abiertas" Icono={TriangleAlert} />
          <Contador n={c.registros} uno="Registro nuevo del hogar" varios="Registros nuevos del hogar" Icono={House} />
        </ul>
      )}

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <section aria-labelledby="por-revisar" className="min-w-0 lg:flex-1">
          {alDia ? (
            <TodoAlDia />
          ) : (
            <>
              <TituloSeccion id="por-revisar" className="lg:text-[15px] lg:tracking-normal lg:text-ink lg:normal-case">
                Por revisar
              </TituloSeccion>
              <ul className="flex flex-col gap-3">
                {porRevisar.map((p) => (
                  <li key={`${p.tipo}-${p.id}`}>
                    <FilaPendiente item={p} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        {desdeHogarYEscuela.length > 0 && (
          <section aria-labelledby="desde-hogar" className="lg:w-[340px] lg:shrink-0">
            <TituloSeccion id="desde-hogar" className="lg:text-[15px] lg:tracking-normal lg:text-ink lg:normal-case">
              Desde el hogar y la escuela
            </TituloSeccion>
            {/* Celular: filas como tarjetas. Escritorio: línea de tiempo (C01 escritorio). */}
            <ul className="flex flex-col gap-3 lg:hidden">
              {desdeHogarYEscuela.map((a) => (
                <li key={a.id}>
                  <ListRow
                    to={a.to}
                    icon={a.origen === 'hogar' ? <House className="size-5" strokeWidth={1.8} /> : <FileText className="size-5" strokeWidth={1.8} />}
                    title={a.titulo}
                    detail={`${a.inicial} · ${a.detalle} · ${fmtCuando(a.fecha)}`}
                  />
                </li>
              ))}
            </ul>
            <LineaTiempo
              className="hidden lg:flex"
              hitos={desdeHogarYEscuela.map((a: ItemActividad) => ({
                id: a.id,
                cuando: `${fmtCuando(a.fecha)} · ${a.origen === 'hogar' ? 'Hogar' : 'Escuela'} · ${a.inicial}`,
                titulo: a.titulo,
                detalle: a.detalle,
              }))}
            />
          </section>
        )}
      </div>
    </>
  )
}

function Contador({ n, uno, varios, Icono }: { n: number; uno: string; varios: string; Icono: typeof Sparkles }) {
  return (
    <li className="flex flex-col rounded-card bg-white p-4">
      <span className="flex items-start justify-between gap-2">
        <span className="text-[28px] leading-none font-bold text-ink">{n}</span>
        <IconTile>
          <Icono className="size-5" strokeWidth={1.8} />
        </IconTile>
      </span>
      <span className="mt-2 text-[13px] leading-snug text-muted">{n === 1 ? uno : varios}</span>
    </li>
  )
}

const ICONO: Record<TipoPendiente, typeof Sparkles> = {
  alerta: TriangleAlert,
  propuesta: Sparkles,
  traduccion: FileText,
  orientacion: GraduationCap,
}

function FilaPendiente({ item }: { item: ItemPendiente }) {
  const Icono = ICONO[item.tipo]
  return (
    <ListRow
      to={item.to}
      iconTone={item.tipo === 'alerta' && item.urgente ? 'danger' : 'info'}
      icon={<Icono className="size-5" strokeWidth={1.8} />}
      title={item.titulo}
      detail={`${item.inicial} · ${item.detalle}`}
      chip={item.urgente ? <Chip tone="danger">Urgente</Chip> : <Chip tone="pending">{item.tipo === 'alerta' ? 'Abierta' : 'Pendiente'}</Chip>}
      aside={fmtCuando(item.fecha)}
    />
  )
}

/** C02 — Todo al día. */
function TodoAlDia() {
  return (
    <div className="flex flex-col items-center px-2 pt-16 text-center md:pt-10">
      <IconoCirculo tone="success">
        <Check className="size-7" strokeWidth={2} />
      </IconoCirculo>
      <h2 className="mt-4 text-[20px] font-bold">Todo al día</h2>
      <p className="mt-1 max-w-[290px] text-[15px] leading-[1.45] text-muted">
        No tiene propuestas, traducciones ni alertas por revisar.
      </p>
      <ButtonLink to="/terapeuta/ninos" variant="secondary" block className="mt-6 md:max-w-[360px]">
        Ver niños y niñas vinculados
      </ButtonLink>
    </div>
  )
}
