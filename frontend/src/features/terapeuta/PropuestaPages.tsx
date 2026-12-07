import { useRef, useState, type FormEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { CalendarDays, GraduationCap, House, Stethoscope, TriangleAlert } from 'lucide-react'
import { MAX_PREGUNTA, MOTIVOS_RECHAZO, type TipoFuente } from '@/api/client'
import type { FuenteCitada, MotivoRechazo, Propuesta } from '@/api/types'
import { Aviso } from '@/components/ui/Aviso'
import { Button } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { Dialog } from '@/components/ui/Dialog'
import { ErrorCarga } from '@/components/ui/ErrorCarga'
import { ListRow } from '@/components/ui/ListRow'
import { IconoCirculo } from '@/components/ui/misc'
import { SkeletonCards } from '@/components/ui/Skeleton'
import { TextArea } from '@/components/ui/TextField'
import { fmtCorto, fmtHora } from '@/lib/fechas'
import { EncabezadoTerapeuta, TituloSeccion } from './comunes'
import { useAprobarPropuesta, useFuentes, usePedirPropuesta, usePropuesta, useRechazarPropuesta } from './consultas'
import { propuestaSchema } from './esquemas'
import { edad } from './textos'

const FUENTES: { id: TipoFuente; label: string }[] = [
  { id: 'sesion', label: 'Sesiones del equipo' },
  { id: 'hogar', label: 'Registros del hogar' },
  { id: 'escuela', label: 'Observaciones del aula' },
  { id: 'salud', label: 'Indicaciones de salud' },
]

/**
 * C09 — Pedir propuesta al Analista; C10 — trabajando; C19 — el Analista no respondió.
 * Figma 9:14721, 9:14782 y 9:15195.
 */
export function PedirPropuestaPage() {
  const ninoId = useParams().id ?? ''
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { data, isPending, error, refetch } = useFuentes(ninoId)
  const pedir = usePedirPropuesta(ninoId)
  const [pregunta, setPregunta] = useState(params.get('pregunta') ?? '')
  const [elegidas, setElegidas] = useState<TipoFuente[] | null>(null)
  const [paso, setPaso] = useState<'form' | 'trabajando' | 'error'>('form')
  const [errorForm, setErrorForm] = useState<string | null>(null)
  const control = useRef<AbortController | null>(null)

  const disponibles = FUENTES.filter((f) => (data?.conteo[f.id] ?? 0) > 0).map((f) => f.id)
  const seleccion = elegidas ?? disponibles
  const total = seleccion.reduce((n, f) => n + (data?.conteo[f] ?? 0), 0)
  const inicial = data?.nino.inicial ?? ''

  async function enviar() {
    const v = propuestaSchema.safeParse({ pregunta, fuentes: seleccion })
    if (!v.success) {
      setErrorForm(v.error.issues[0]?.message ?? 'Revise el formulario.')
      return
    }
    setErrorForm(null)
    setPaso('trabajando')
    control.current = new AbortController()
    try {
      const p = await pedir.mutateAsync({ ...v.data, signal: control.current.signal })
      navigate(`/terapeuta/propuestas/${p.id}`, { replace: true })
    } catch {
      // Cancelado: ya volvió al formulario. Otro error: C19.
      if (!control.current?.signal.aborted) setPaso('error')
    }
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    void enviar()
  }

  function cancelar() {
    control.current?.abort()
    setPaso('form')
  }

  const encabezado = (
    <EncabezadoTerapeuta
      back={`/terapeuta/ninos/${ninoId}`}
      eyebrow={data ? `Agente Analista · ${inicial} · ${edad(data.nino.edad)}` : ' '}
      title="Pedir propuesta"
    />
  )

  if (paso === 'trabajando')
    return (
      <div className="md:max-w-[560px]">
        {encabezado}
        <div role="status" className="flex flex-col items-center px-2 pt-20 text-center md:pt-12">
          <span aria-hidden className="size-12 animate-spin rounded-full border-4 border-primary-soft border-t-primary motion-reduce:animate-none" />
          <p className="mt-6 text-[20px] font-bold">Revisando {total} registros…</p>
          <p className="mt-1 text-[15px] text-muted">Suele tardar menos de 10 segundos.</p>
        </div>
        <Button variant="secondary" block className="mt-6" onClick={cancelar}>
          Cancelar
        </Button>
      </div>
    )

  if (paso === 'error')
    return (
      <div className="md:max-w-[560px]">
        {encabezado}
        <div role="alert" className="flex flex-col items-center px-2 pt-16 text-center md:pt-10">
          <IconoCirculo tone="pending">
            <TriangleAlert className="size-7" strokeWidth={1.8} />
          </IconoCirculo>
          <h2 className="mt-4 text-[20px] font-bold">El Analista no respondió</h2>
          <p className="mt-1 max-w-[300px] text-[15px] leading-[1.45] text-muted">
            No se cambió nada en el plan de {inicial} Puede intentarlo de nuevo en unos minutos.
          </p>
        </div>
        <div className="mt-6 flex flex-col gap-3">
          <Button block onClick={() => void enviar()}>
            Reintentar
          </Button>
          <Button variant="secondary" block onClick={() => navigate(`/terapeuta/ninos/${ninoId}`)}>
            Volver a la ficha
          </Button>
        </div>
      </div>
    )

  return (
    <div className="md:max-w-[560px]">
      {encabezado}
      {isPending ? (
        <SkeletonCards lineas={[2, 3, 4]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <Aviso>
            El Analista solo usa los registros de {inicial} que usted puede ver. Su propuesta queda pendiente hasta que usted la apruebe.
          </Aviso>
          <TextArea
            label="¿Qué quiere revisar?"
            name="pregunta"
            value={pregunta}
            onChange={(e) => setPregunta(e.target.value)}
            maxLength={MAX_PREGUNTA}
            rows={3}
            placeholder="Ej.: ¿Cómo llevar la pausa de movimiento a la rutina de la mañana?"
            error={errorForm && !pregunta.trim() ? errorForm : undefined}
          />
          <fieldset>
            <legend className="mb-2 text-[13px] font-bold">Fuentes que puede usar</legend>
            <div className="flex flex-col gap-1">
              {FUENTES.map((f) => {
                const n = data.conteo[f.id]
                return (
                  <label key={f.id} className="flex min-h-10 cursor-pointer items-center gap-3 text-[16px] has-disabled:cursor-not-allowed has-disabled:text-subtle">
                    <input
                      type="checkbox"
                      checked={seleccion.includes(f.id)}
                      disabled={n === 0}
                      onChange={(e) => setElegidas(e.target.checked ? [...seleccion, f.id] : seleccion.filter((x) => x !== f.id))}
                      className="size-5 shrink-0 accent-primary"
                    />
                    {f.label} ({n})
                  </label>
                )
              })}
            </div>
            {errorForm && pregunta.trim() && (
              <p role="alert" className="mt-1 text-[13px] text-danger">
                {errorForm}
              </p>
            )}
          </fieldset>
          <Button type="submit" block>
            Pedir propuesta
          </Button>
        </form>
      )}
    </div>
  )
}

const ICONO_FUENTE: Record<FuenteCitada['tipo'], typeof House> = {
  sesion: CalendarDays,
  hogar: House,
  escuela: GraduationCap,
  salud: Stethoscope,
}

/** C11 — Propuesta del Analista; C12 — rechazar con motivo. Figma 9:14819 y 9:14900. */
export function PropuestaPage() {
  const id = useParams().id ?? ''
  const navigate = useNavigate()
  const { data, isPending, error, refetch } = usePropuesta(id)
  const aprobar = useAprobarPropuesta()
  const [rechazando, setRechazando] = useState(false)
  const [errorAccion, setErrorAccion] = useState<string | null>(null)

  async function onAprobar() {
    setErrorAccion(null)
    try {
      const { traduccionId } = await aprobar.mutateAsync(id)
      navigate(`/terapeuta/traducciones/${traduccionId}`, {
        state: { aviso: 'Propuesta aprobada. Revise la versión para la familia.' },
      })
    } catch {
      setErrorAccion('No pudimos aprobar la propuesta. Revise su conexión e intente de nuevo.')
    }
  }

  const p = data?.propuesta
  return (
    <div className="md:max-w-[720px]">
      <EncabezadoTerapeuta
        back="/terapeuta"
        eyebrow={data && p ? `${data.nino.inicial} · ${edad(data.nino.edad)} · ${fmtCorto(p.creadaEn)} ${fmtHora(p.creadaEn)}` : ' '}
        title="Propuesta del Analista"
      />
      {isPending ? (
        <SkeletonCards lineas={[4, 2, 2]} />
      ) : error || !p ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <>
          <EstadoPropuesta p={p} />
          <h2 className="mt-3 text-[20px] leading-snug font-bold">{p.titulo}</h2>
          <p className="mt-1 text-[16px] leading-[1.5]">{p.detalle}</p>

          <TituloSeccion className="mt-4 mb-1">Por qué lo propone</TituloSeccion>
          <p className="text-[16px] leading-[1.5]">{p.porQue}</p>

          <TituloSeccion className="mt-4">Fuentes citadas ({p.fuentes.length})</TituloSeccion>
          <ul className="flex flex-col gap-3">
            {p.fuentes.map((f) => {
              const Icono = ICONO_FUENTE[f.tipo]
              return (
                <li key={`${f.tipo}-${f.id}`}>
                  <ListRow
                    to={`/terapeuta/ninos/${p.ninoId}/registros`}
                    icon={<Icono className="size-5" strokeWidth={1.8} />}
                    title={f.titulo}
                    detail={f.tipo === 'hogar' ? f.fragmento : `“${f.fragmento}”`}
                  />
                </li>
              )
            })}
          </ul>
          <p className="mt-4 text-[13px] text-muted">La IA no diagnostica ni decide. Usted aprueba o rechaza.</p>

          {errorAccion && (
            <Aviso tono="error" className="mt-4">
              {errorAccion}
            </Aviso>
          )}
          {p.estado === 'pendiente' && (
            <div className="mt-6 grid grid-cols-2 gap-3 md:flex md:justify-end">
              <Button variant="dangerSoft" onClick={() => setRechazando(true)} className="md:px-8">
                Rechazar
              </Button>
              <Button onClick={() => void onAprobar()} disabled={aprobar.isPending} className="md:px-8">
                {aprobar.isPending ? 'Aprobando…' : 'Aprobar'}
              </Button>
            </div>
          )}
          <DialogoRechazo id={id} abierto={rechazando} onCerrar={() => setRechazando(false)} />
        </>
      )}
    </div>
  )
}

function EstadoPropuesta({ p }: { p: Propuesta }) {
  if (p.estado === 'pendiente') return <Chip tone="pending">Pendiente de aprobación</Chip>
  if (p.estado === 'aprobada')
    return <Chip tone="success">Aprobada{p.decididaEn ? ` el ${fmtCorto(p.decididaEn)}` : ''}</Chip>
  return (
    <div className="flex flex-col items-start gap-2">
      <Chip tone="danger">Rechazada{p.decididaEn ? ` el ${fmtCorto(p.decididaEn)}` : ''}</Chip>
      {p.motivoRechazo && (
        <p className="text-[14px] text-muted">
          Motivo: {MOTIVOS_RECHAZO[p.motivoRechazo]}
          {p.comentarioRechazo ? ` · “${p.comentarioRechazo}”` : ''}
        </p>
      )}
    </div>
  )
}

/** C12 — Hoja para rechazar con motivo: vuelve al Analista para mejorar la próxima propuesta. */
function DialogoRechazo({ id, abierto, onCerrar }: { id: string; abierto: boolean; onCerrar: () => void }) {
  const navigate = useNavigate()
  const rechazar = useRechazarPropuesta(id)
  const [motivo, setMotivo] = useState<MotivoRechazo | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!motivo) {
      setError('Elija un motivo.')
      return
    }
    const comentario = String(new FormData(e.currentTarget).get('comentario') ?? '')
    try {
      await rechazar.mutateAsync({ motivo, comentario })
      navigate('/terapeuta', { state: { aviso: 'Propuesta rechazada. El Analista recibió su motivo.' } })
    } catch {
      setError('No pudimos rechazar la propuesta. Revise su conexión e intente de nuevo.')
    }
  }

  return (
    <Dialog abierto={abierto} onCerrar={onCerrar} eyebrow="Rechazar propuesta" titulo="¿Por qué la rechaza?">
      <form onSubmit={onSubmit} noValidate>
        <p className="mt-1 text-[15px] leading-[1.45] text-muted">Cuéntele al Analista por qué, para que la próxima propuesta sea mejor.</p>
        <fieldset className="mt-3 flex flex-col gap-1">
          <legend className="sr-only">Motivo</legend>
          {(Object.keys(MOTIVOS_RECHAZO) as MotivoRechazo[]).map((m) => (
            <label
              key={m}
              className="-mx-2 flex min-h-11 cursor-pointer items-center gap-3 rounded-[12px] px-2 text-[16px] has-checked:bg-primary-soft has-checked:font-bold"
            >
              <input
                type="radio"
                name="motivo"
                value={m}
                checked={motivo === m}
                onChange={() => {
                  setMotivo(m)
                  setError(null)
                }}
                className="size-5 shrink-0 accent-primary"
              />
              {MOTIVOS_RECHAZO[m]}
            </label>
          ))}
        </fieldset>
        <div className="mt-3">
          <TextArea
            label="Comentario (opcional)"
            name="comentario"
            rows={3}
            maxLength={300}
            placeholder="Ej.: la psicóloga trabaja calma antes del colegio"
            className="min-h-20"
          />
        </div>
        {error && (
          <p role="alert" className="mt-2 text-[13px] text-danger">
            {error}
          </p>
        )}
        <Button type="submit" block className="mt-4" disabled={rechazar.isPending}>
          {rechazar.isPending ? 'Rechazando…' : 'Rechazar propuesta'}
        </Button>
      </form>
    </Dialog>
  )
}
