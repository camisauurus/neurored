import { useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { Aviso } from '@/components/ui/Aviso'
import { Button } from '@/components/ui/Button'
import { Eyebrow } from '@/components/ui/Card'
import { Chip } from '@/components/ui/Chip'
import { ListRow } from '@/components/ui/ListRow'
import { IconoCirculo } from '@/components/ui/misc'
import { SkeletonCards } from '@/components/ui/Skeleton'
import { ChipResultado, EncabezadoFamilia, ErrorCarga, IconoDe } from './comunes'
import { useTareas } from './consultas'
import { leerPendientes } from './pendientes'
import { familiaDe } from './textos'

/** B04 — Tareas para la casa; B05 — sin tareas pendientes. Figma 4:4215 / 10:15832 y 4:3268 / 10:16495. */
export function TareasPage() {
  const { data, isPending, error, refetch } = useTareas()
  const [verAnteriores, setVerAnteriores] = useState(false)
  const pendientesEnDispositivo = leerPendientes().length

  return (
    <div className="md:max-w-[720px]">
      <EncabezadoFamilia eyebrow={data ? familiaDe(data.nino.inicial) : ' '} title="Tareas para la casa" />
      {isPending ? (
        <SkeletonCards lineas={[2, 3, 3]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <>
          {pendientesEnDispositivo > 0 && (
            <Aviso tono="alerta" className="mb-3">
              Tiene {pendientesEnDispositivo === 1 ? '1 registro guardado' : `${pendientesEnDispositivo} registros guardados`} en
              este dispositivo. Se enviará cuando vuelva la conexión.
            </Aviso>
          )}

          {data.hoy.length === 0 && !verAnteriores ? (
            <div className="flex flex-col items-center pt-12 text-center md:mx-auto md:max-w-[400px]">
              <IconoCirculo tone="success">
                <Check className="size-[26px]" strokeWidth={2} />
              </IconoCirculo>
              <h2 className="mt-4 text-[20px] font-bold">No tiene tareas pendientes</h2>
              <p className="mt-0.5 text-[15px] leading-[1.45] text-muted">
                Buen trabajo. Su terapeuta publicará las próximas después de la siguiente sesión.
              </p>
              <Button variant="secondary" block className="mt-6" onClick={() => setVerAnteriores(true)}>
                Ver tareas anteriores
              </Button>
            </div>
          ) : (
            <>
              <Aviso>
                Esta semana: {data.usadasSemana} de {data.limiteSemana} tareas. Su terapeuta fijó un máximo de {data.limiteSemana} por
                semana.
              </Aviso>

              {data.hoy.length > 0 && (
                <Seccion titulo="Hoy">
                  {data.hoy.map((t) => (
                    <ListRow
                      key={t.id}
                      to={`/familia/tareas/${t.id}`}
                      icon={<IconoDe icono={t.icono} />}
                      title={t.titulo}
                      detail={`${t.duracionMin} min · ${t.momento}`}
                      chip={<Chip tone="pending">Pendiente</Chip>}
                    />
                  ))}
                </Seccion>
              )}

              {data.estaSemana.length > 0 && (
                <Seccion titulo="Esta semana">
                  {data.estaSemana.map(({ registro, tarea }) => (
                    <ListRow
                      key={registro.id}
                      to={`/familia/tareas/${tarea.id}`}
                      icon={<IconoDe icono={tarea.icono} />}
                      title={tarea.titulo}
                      detail={`${tarea.duracionMin} min · ${tarea.momento}`}
                      chip={<ChipResultado resultado={registro.resultado} fecha={registro.fecha} />}
                    />
                  ))}
                </Seccion>
              )}

              {data.anteriores.length > 0 && (
                <Seccion titulo="Semanas anteriores">
                  {data.anteriores.map(({ tarea, registros }) => (
                    <ListRow
                      key={tarea.id}
                      to={`/familia/tareas/${tarea.id}`}
                      icon={<IconoDe icono={tarea.icono} />}
                      title={tarea.titulo}
                      detail={`${tarea.duracionMin} min · ${registros} ${registros === 1 ? 'registro' : 'registros'}`}
                    />
                  ))}
                </Seccion>
              )}
            </>
          )}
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
