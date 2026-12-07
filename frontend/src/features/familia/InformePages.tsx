import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import type { NivelLectura } from '@/api/types'
import { Aviso } from '@/components/ui/Aviso'
import { ButtonLink } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { SkeletonCards } from '@/components/ui/Skeleton'
import { fmtCorto, fmtPeriodo } from '@/lib/fechas'
import { EncabezadoFamilia, ErrorCarga, TerminoBoton } from './comunes'
import { useInforme } from './consultas'

const NIVEL: Record<NivelLectura, string> = { basico: 'básico', intermedio: 'intermedio', detallado: 'detallado' }

/** B10 — Informe en lenguaje claro (Figma 4:3583 / 10:16658). B11, el glosario, se abre desde las etiquetas. */
export function InformePage() {
  const { id = '' } = useParams()
  const { data, isPending, error, refetch } = useInforme(id)

  return (
    <div className="md:max-w-[720px]">
      <EncabezadoFamilia
        back="/familia"
        eyebrow={data ? `${data.disciplinaNombre} · ${fmtPeriodo(data.informe.periodoDesde, data.informe.periodoHasta)}` : ' '}
        title="Informe en lenguaje claro"
      />
      {isPending ? (
        <SkeletonCards lineas={[2, 4, 3]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <>
          <Aviso>
            Aprobado por {data.aprobadaPor}
            {data.informe.aprobadaEn ? ` el ${fmtCorto(data.informe.aprobadaEn)}` : ''}. Escrito en nivel{' '}
            {NIVEL[data.informe.nivel]}; puede cambiarlo en{' '}
            <Link to="/familia/cuenta/lectura" className="font-bold text-primary-strong underline underline-offset-2">
              Mi cuenta
            </Link>
            .
          </Aviso>

          <div className="mt-4 flex flex-col gap-3">
            <Bloque titulo="Lo que vimos">
              <p>{data.informe.loQueVimos}</p>
              {data.terminos.some((t) => data.informe.terminosGlosario.includes(t.id)) && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {data.terminos
                    .filter((t) => data.informe.terminosGlosario.includes(t.id))
                    .map((t) => (
                      <TerminoBoton key={t.id} id={t.id}>
                        {t.termino}
                      </TerminoBoton>
                    ))}
                </div>
              )}
            </Bloque>
            <Bloque titulo="Lo que vamos a probar">
              <p>{data.informe.loQueVamosAProbar}</p>
            </Bloque>
            <Bloque titulo="Cómo puede ayudar en casa">
              <p>{data.informe.comoAyudarEnCasa}</p>
            </Bloque>
          </div>

          {data.informe.tareaId && (
            <ButtonLink to={`/familia/tareas/${data.informe.tareaId}`} variant="secondary" block className="mt-4 md:w-auto md:px-8">
              Ir a la tarea
            </ButtonLink>
          )}

          <hr className="my-5 border-divider" />
          <Link
            to={`/familia/informes/${data.informe.id}/original`}
            className="text-[15px] font-bold text-primary-strong underline decoration-[1.2px] underline-offset-2"
          >
            Ver informe original del equipo
          </Link>
          <p className="mt-1 text-[12px] text-muted">Texto técnico, tal como lo escribió la terapeuta.</p>
        </>
      )}
    </div>
  )
}

function Bloque({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="text-[16px] leading-[1.45]">
      <h2 className="font-bold">{titulo}</h2>
      {children}
    </section>
  )
}

/** B12 — Informe original del equipo, con las palabras técnicas que abren el glosario (Figma 4:3646 / 10:17089). */
export function InformeOriginalPage() {
  const { id = '' } = useParams()
  const { data, isPending, error, refetch } = useInforme(id)

  return (
    <div className="md:max-w-[720px]">
      <EncabezadoFamilia
        back={`/familia/informes/${id}`}
        eyebrow={data ? `${data.disciplinaNombre} · ${fmtCorto(data.informe.periodoHasta)}` : ' '}
        title="Informe original"
      />
      {isPending ? (
        <SkeletonCards lineas={[2, 4]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <>
          <Aviso>Este es el texto técnico del equipo. La versión en lenguaje claro dice lo mismo con otras palabras.</Aviso>
          <Card className="mt-4 text-[16px] leading-[1.5]">
            <TextoConGlosario texto={data.informe.textoOriginal} />
          </Card>
          <p className="mt-4 text-[12px] text-muted">Toque una palabra subrayada para ver su significado.</p>
          <ButtonLink to={`/familia/informes/${id}`} variant="secondary" block className="mt-4 md:w-auto md:px-8">
            Volver a la versión clara
          </ButtonLink>
        </>
      )}
    </div>
  )
}

/** Convierte "[[texto|id]]" en palabras que abren su explicación del glosario. */
function TextoConGlosario({ texto }: { texto: string }) {
  const partes: ReactNode[] = []
  const re = /\[\[([^|\]]+)\|([^\]]+)\]\]/g
  let ultimo = 0
  for (const m of texto.matchAll(re)) {
    partes.push(texto.slice(ultimo, m.index))
    partes.push(
      <TerminoBoton key={m.index} id={m[2]} variante="enlinea">
        {m[1]}
      </TerminoBoton>,
    )
    ultimo = m.index + m[0].length
  }
  partes.push(texto.slice(ultimo))
  return <p>{partes}</p>
}
