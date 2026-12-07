import { useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Check, Lock } from 'lucide-react'
import type { BorradorFamilia, Traduccion } from '@/api/types'
import { Aviso } from '@/components/ui/Aviso'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Card, Eyebrow } from '@/components/ui/Card'
import { Chip } from '@/components/ui/Chip'
import { Dialog } from '@/components/ui/Dialog'
import { ErrorCarga } from '@/components/ui/ErrorCarga'
import { IconoCirculo } from '@/components/ui/misc'
import { SegmentosTabs } from '@/components/ui/Segmentos'
import { SkeletonCards } from '@/components/ui/Skeleton'
import { TextArea, TextField } from '@/components/ui/TextField'
import { Toast } from '@/components/ui/Toast'
import { useAvisoRuta } from '@/components/ui/useAvisoRuta'
import { cx } from '@/lib/cx'
import { fmtCorto, fmtHora } from '@/lib/fechas'
import { EncabezadoTerapeuta, TituloSeccion } from './comunes'
import {
  useAprobarOrientacion,
  useAprobarTraduccion,
  useEditarOrientacion,
  useEditarTraduccion,
  useOrientacion,
  useOtraVersionOrientacion,
  useOtraVersionTraduccion,
  usePendientes,
  useTraduccion,
} from './consultas'
import { sinMarcas } from './textos'

const NIVEL = { basico: 'nivel básico', intermedio: 'nivel intermedio', detallado: 'nivel detallado' } as const

/** "Pausa de movimiento · 1 min · 3 días" */
function resumenTarea(t: NonNullable<Traduccion['tareaPropuesta']>) {
  return `${t.titulo} · ${t.duracionMin} min · ${t.diasPorSemana} ${t.diasPorSemana === 1 ? 'día' : 'días'}`
}

/**
 * C13 — Aprobar traducción (versión clara); C14 — ver el original. En escritorio
 * van lado a lado (Figma 10:19415). Figma 9:15006 y 9:15398.
 */
export function TraduccionPage() {
  const id = useParams().id ?? ''
  const navigate = useNavigate()
  const { data, isPending, error, refetch } = useTraduccion(id)
  const aprobar = useAprobarTraduccion()
  const otraVersion = useOtraVersionTraduccion()
  const [pestana, setPestana] = useState<'clara' | 'original'>('clara')
  const [editando, setEditando] = useState(false)
  const [aviso, cerrarAviso] = useAvisoRuta()
  const [mensaje, setMensaje] = useState<string | null>(null)
  const [errorAccion, setErrorAccion] = useState<string | null>(null)

  async function onAprobar() {
    setErrorAccion(null)
    try {
      await aprobar.mutateAsync(id)
      navigate(`/terapeuta/traducciones/${id}/publicada`, { replace: true })
    } catch {
      setErrorAccion('No pudimos publicar la traducción. Revise su conexión e intente de nuevo.')
    }
  }

  async function onOtraVersion() {
    setErrorAccion(null)
    try {
      await otraVersion.mutateAsync(id)
      setMensaje('El Agente Traductor preparó una versión más breve.')
    } catch {
      setErrorAccion('No pudimos pedir otra versión. Intente de nuevo en unos minutos.')
    }
  }

  const t = data?.traduccion
  const pendiente = t?.estado === 'pendiente'
  const ocupado = aprobar.isPending || otraVersion.isPending

  const acciones = (
    <>
      <Button variant="secondary" size="md" onClick={() => setEditando(true)} disabled={ocupado} className="px-2 text-[14px] whitespace-nowrap md:order-2 md:px-4 md:text-[15px]">
        Editar texto
      </Button>
      <Button variant="secondary" size="md" onClick={() => void onOtraVersion()} disabled={ocupado} className="px-2 text-[14px] whitespace-nowrap md:order-1 md:px-4 md:text-[15px]">
        {otraVersion.isPending ? 'Pidiendo…' : 'Pedir otra versión'}
      </Button>
      <Button
        onClick={() => void onAprobar()}
        disabled={ocupado}
        className="col-span-2 -order-1 md:order-3 md:col-span-1 md:min-h-11 md:px-6"
      >
        {aprobar.isPending ? 'Publicando…' : 'Aprobar y publicar'}
      </Button>
    </>
  )

  return (
    <div className="lg:max-w-[1000px]">
      <EncabezadoTerapeuta
        back="/terapeuta"
        eyebrow={data && t ? `Para la familia de ${data.nino.inicial} · ${NIVEL[t.nivel]}` : ' '}
        title="Aprobar traducción"
      />
      {isPending ? (
        <SkeletonCards lineas={[4, 2, 1]} />
      ) : error || !t ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <>
          <div className="mb-4 hidden items-center justify-between gap-3 md:flex">
            <EstadoTraduccion t={t} aprobadaPor={data.aprobadaPor} />
            {pendiente && <div className="flex gap-3">{acciones}</div>}
          </div>
          <div className="mb-4 md:hidden">
            {!pendiente && <EstadoTraduccion t={t} aprobadaPor={data.aprobadaPor} />}
          </div>

          <SegmentosTabs
            etiqueta="Versiones del informe"
            idPanel="trad"
            items={[
              { id: 'clara', label: 'Versión clara' },
              { id: 'original', label: 'Original' },
            ]}
            activo={pestana}
            onCambiar={setPestana}
            className="mb-4 md:hidden"
          />

          <div className="grid gap-4 md:grid-cols-2 md:gap-6">
            {/* Original: a la izquierda en escritorio (C14) */}
            <div
              id="trad-original"
              role="tabpanel"
              aria-labelledby="trad-tab-original"
              className={cx('flex-col gap-4 md:flex', pestana === 'original' ? 'flex' : 'hidden')}
            >
              <div className="rounded-card bg-primary-soft p-4 md:p-5">
                <Eyebrow>Texto original del equipo</Eyebrow>
                <p className="mt-1 text-[16px] leading-[1.5]">{sinMarcas(t.textoOriginal)}</p>
                {t.fuentes.length > 0 && <p className="mt-2 text-[13px] text-muted">Fuentes: {t.fuentes.join(' · ')}</p>}
              </div>
              {t.comparacion.length > 0 && (
                <section aria-labelledby="comparar-escritorio" className="hidden md:block">
                  <TituloSeccion id="comparar-escritorio">Comparar términos</TituloSeccion>
                  <div className="rounded-card bg-white px-4 py-2">
                    <table className="w-full text-left text-[15px]">
                      <thead>
                        <tr className="border-b border-divider text-[11px] tracking-wide text-muted uppercase">
                          <th scope="col" className="py-3 pr-4 font-bold">
                            Original
                          </th>
                          <th scope="col" className="py-3 font-bold">
                            Versión clara
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {t.comparacion.map((c) => (
                          <tr key={c.original} className="border-b border-divider last:border-0">
                            <td className="py-3 pr-4">{c.original}</td>
                            <td className="py-3">{c.claro}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </div>

            {/* Versión clara: a la derecha en escritorio (C13) */}
            <div
              id="trad-clara"
              role="tabpanel"
              aria-labelledby="trad-tab-clara"
              className={cx('flex-col gap-4 md:flex', pestana === 'clara' ? 'flex' : 'hidden')}
            >
              <div className="rounded-card bg-white p-4 md:border-[1.5px] md:border-primary md:p-5">
                <Eyebrow>Versión clara para la familia</Eyebrow>
                <div className="mt-1 flex flex-col gap-2 text-[16px] leading-[1.5]">
                  <p>{t.loQueVimos}</p>
                  <p>{t.loQueVamosAProbar}</p>
                  <p>
                    <span className="font-bold">Cómo ayudar en casa: </span>
                    {t.comoAyudarEnCasa}
                  </p>
                </div>
                <p className="mt-2 text-[13px] text-muted">
                  {t.editadaPorTerapeuta ? 'Editado por usted' : `Generado por el Agente Traductor${t.version > 1 ? ` (versión ${t.version})` : ''}`} · no agrega datos
                  nuevos
                </p>
              </div>

              {t.comparacion.length > 0 && (
                <section aria-labelledby="comparar" className="md:hidden">
                  <TituloSeccion id="comparar">Comparar términos</TituloSeccion>
                  <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[15px]">
                    {t.comparacion.map((c) => (
                      <div key={c.original} className="contents">
                        <dt className="text-muted">{c.original}</dt>
                        <dd className="font-bold">{c.claro}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}

              {t.tareaPropuesta && pendiente && (
                <section aria-labelledby="tarea-nueva">
                  <TituloSeccion id="tarea-nueva">Tarea para el hogar que se creará</TituloSeccion>
                  <Card className="text-[16px] font-bold">{resumenTarea(t.tareaPropuesta)}</Card>
                </section>
              )}
              {pendiente && (
                <p className="text-[13px] leading-[1.45] text-muted">
                  Al aprobar, queda registrado quién aprobó y cuándo. La familia no ve nada antes.
                </p>
              )}
            </div>
          </div>

          {errorAccion && (
            <Aviso tono="error" className="mt-4">
              {errorAccion}
            </Aviso>
          )}
          {pendiente && <div className="mt-6 grid grid-cols-2 gap-3 md:hidden">{acciones}</div>}
          <DialogoEditarTraduccion t={t} abierto={editando} onCerrar={() => setEditando(false)} />
        </>
      )}
      <Toast
        mensaje={mensaje ?? aviso}
        onCerrar={() => {
          setMensaje(null)
          if (aviso) cerrarAviso()
        }}
      />
    </div>
  )
}

function EstadoTraduccion({ t, aprobadaPor }: { t: Traduccion; aprobadaPor: string | null }) {
  if (t.estado === 'pendiente') return <Chip tone="pending">Pendiente de aprobación</Chip>
  return (
    <Chip tone="success">
      Publicada{t.aprobadaEn ? ` el ${fmtCorto(t.aprobadaEn)}` : ''}
      {aprobadaPor ? ` · ${aprobadaPor}` : ''}
    </Chip>
  )
}

function DialogoEditarTraduccion({ t, abierto, onCerrar }: { t: Traduccion; abierto: boolean; onCerrar: () => void }) {
  const editar = useEditarTraduccion(t.id)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const texto: BorradorFamilia = {
      resumen: String(f.get('resumen') ?? ''),
      loQueVimos: String(f.get('loQueVimos') ?? ''),
      loQueVamosAProbar: String(f.get('loQueVamosAProbar') ?? ''),
      comoAyudarEnCasa: String(f.get('comoAyudarEnCasa') ?? ''),
    }
    if (Object.values(texto).some((v) => !v.trim())) {
      setError('Complete todos los campos: la familia ve cada uno.')
      return
    }
    try {
      await editar.mutateAsync(texto)
      setError(null)
      onCerrar()
    } catch {
      setError('No pudimos guardar los cambios. Revise su conexión e intente de nuevo.')
    }
  }

  return (
    <Dialog abierto={abierto} onCerrar={onCerrar} eyebrow="Versión clara" titulo="Editar texto">
      <form onSubmit={onSubmit} noValidate className="mt-3 flex flex-col gap-3" key={`${t.id}-${t.version}-${abierto}`}>
        <TextArea label="Resumen para el inicio" name="resumen" defaultValue={t.resumen} rows={2} maxLength={300} />
        <TextArea label="Lo que vimos" name="loQueVimos" defaultValue={t.loQueVimos} rows={3} maxLength={500} />
        <TextArea label="Lo que vamos a probar" name="loQueVamosAProbar" defaultValue={t.loQueVamosAProbar} rows={2} maxLength={500} />
        <TextArea label="Cómo ayudar en casa" name="comoAyudarEnCasa" defaultValue={t.comoAyudarEnCasa} rows={3} maxLength={500} />
        {error && (
          <p role="alert" className="text-[13px] text-danger">
            {error}
          </p>
        )}
        <Button type="submit" block disabled={editar.isPending}>
          {editar.isPending ? 'Guardando…' : 'Guardar cambios'}
        </Button>
      </form>
    </Dialog>
  )
}

/** C15 — Publicado: la familia ya puede leerlo (Figma 9:15291). */
export function PublicadaPage() {
  const id = useParams().id ?? ''
  const { data, isPending, error, refetch } = useTraduccion(id)
  const { data: pend } = usePendientes()
  const t = data?.traduccion
  const orientacion = pend?.porRevisar.find((p) => p.tipo === 'orientacion' && p.ninoId === t?.ninoId)

  return (
    <div className="md:max-w-[560px]">
      <EncabezadoTerapeuta back="/terapeuta" eyebrow={data ? `Para la familia de ${data.nino.inicial}` : ' '} title="Publicado" />
      {isPending ? (
        <SkeletonCards lineas={[3]} />
      ) : error || !t ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : t.estado !== 'aprobada' ? (
        <Aviso tono="alerta">
          Esta traducción aún no está publicada.{' '}
          <ButtonLink to={`/terapeuta/traducciones/${id}`} variant="ghost" size="sm">
            Revisarla
          </ButtonLink>
        </Aviso>
      ) : (
        <>
          <div role="status" className="flex flex-col items-center px-2 pt-10 text-center md:pt-6">
            <IconoCirculo tone="success">
              <Check className="size-7" strokeWidth={2} />
            </IconoCirculo>
            <h2 className="mt-4 text-[20px] font-bold">La familia ya puede leerlo</h2>
            <p className="mt-1 max-w-[300px] text-[15px] leading-[1.45] text-muted">
              {data.familia ?? 'La familia'} verá el informe{t.tareaId ? ' y la nueva tarea' : ''} en su inicio. Aprobado por{' '}
              {data.aprobadaPor ?? 'usted'}
              {t.aprobadaEn ? ` el ${fmtCorto(t.aprobadaEn)}${t.aprobadaEn.includes('T') ? ` a las ${fmtHora(t.aprobadaEn)}` : ''}` : ''}.
            </p>
          </div>
          <div className="mt-6 flex flex-col gap-3">
            {orientacion && <ButtonLink to={orientacion.to}>Aprobar orientación para el aula</ButtonLink>}
            <ButtonLink to="/terapeuta" variant="secondary">
              Volver a pendientes
            </ButtonLink>
          </div>
        </>
      )}
    </div>
  )
}

/** C16 — Orientación para el aula: versión sin datos clínicos para el docente (Figma 9:15238). */
export function OrientacionPage() {
  const id = useParams().id ?? ''
  const navigate = useNavigate()
  const { data, isPending, error, refetch } = useOrientacion(id)
  const aprobar = useAprobarOrientacion()
  const otraVersion = useOtraVersionOrientacion()
  const [editando, setEditando] = useState(false)
  const [mensaje, setMensaje] = useState<string | null>(null)
  const [errorAccion, setErrorAccion] = useState<string | null>(null)
  const o = data?.orientacion
  const ocupado = aprobar.isPending || otraVersion.isPending

  async function onAprobar() {
    setErrorAccion(null)
    try {
      await aprobar.mutateAsync(id)
      navigate('/terapeuta', { state: { aviso: `Orientación enviada a ${data?.docente ?? 'la escuela'}.` } })
    } catch {
      setErrorAccion('No pudimos enviar la orientación. Revise su conexión e intente de nuevo.')
    }
  }

  async function onOtraVersion() {
    setErrorAccion(null)
    try {
      await otraVersion.mutateAsync(id)
      setMensaje('El Agente Traductor preparó una versión más breve.')
    } catch {
      setErrorAccion('No pudimos pedir otra versión. Intente de nuevo en unos minutos.')
    }
  }

  return (
    <div className="md:max-w-[640px]">
      <EncabezadoTerapeuta
        back="/terapeuta"
        eyebrow={data ? `Para ${data.docente} · ${data.nino.inicial}` : ' '}
        title="Orientación para el aula"
      />
      {isPending ? (
        <SkeletonCards lineas={[1, 4]} />
      ) : error || !o ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <>
          <div className="flex items-start gap-3 rounded-control bg-track/70 px-4 py-3 text-[14px] leading-[1.45]">
            <Lock className="mt-0.5 size-5 shrink-0 text-muted" strokeWidth={1.8} aria-hidden />
            Versión para la escuela: sin diagnósticos, medicación ni notas clínicas.
          </div>
          <Card className="mt-4">
            <Bloque titulo="Estrategia para el aula">
              <p className="font-bold">{o.titulo}</p>
              <p>{o.descripcion}</p>
            </Bloque>
            <Bloque titulo="Qué observar" className="mt-2">
              <p>{o.queObservar}</p>
            </Bloque>
          </Card>
          <p className="mt-3 text-[13px] text-muted">
            Generado por el Agente Traductor{o.version > 1 ? ` (versión ${o.version})` : ''}.
          </p>
          {o.estado === 'aprobada' && (
            <Aviso tono="exito" className="mt-4">
              Enviada a {data.docente}
              {o.aprobadaEn ? ` el ${fmtCorto(o.aprobadaEn)}` : ''}.
            </Aviso>
          )}
          {errorAccion && (
            <Aviso tono="error" className="mt-4">
              {errorAccion}
            </Aviso>
          )}
          {o.estado === 'pendiente' && (
            <div className="mt-5 grid grid-cols-2 gap-3">
              <Button className="col-span-2" onClick={() => void onAprobar()} disabled={ocupado}>
                {aprobar.isPending ? 'Enviando…' : 'Aprobar y enviar al docente'}
              </Button>
              <Button variant="secondary" size="md" onClick={() => setEditando(true)} disabled={ocupado} className="px-2 text-[14px] whitespace-nowrap">
                Editar texto
              </Button>
              <Button variant="secondary" size="md" onClick={() => void onOtraVersion()} disabled={ocupado} className="px-2 text-[14px] whitespace-nowrap">
                {otraVersion.isPending ? 'Pidiendo…' : 'Pedir otra versión'}
              </Button>
            </div>
          )}
          <DialogoEditarOrientacion
            id={id}
            valores={{ titulo: o.titulo, descripcion: o.descripcion, queObservar: o.queObservar }}
            version={o.version}
            abierto={editando}
            onCerrar={() => setEditando(false)}
          />
        </>
      )}
      <Toast mensaje={mensaje} onCerrar={() => setMensaje(null)} />
    </div>
  )
}

function Bloque({ titulo, children, className }: { titulo: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx('text-[16px] leading-[1.5]', className)}>
      <Eyebrow>{titulo}</Eyebrow>
      {children}
    </div>
  )
}

function DialogoEditarOrientacion({
  id,
  valores,
  version,
  abierto,
  onCerrar,
}: {
  id: string
  valores: { titulo: string; descripcion: string; queObservar: string }
  version: number
  abierto: boolean
  onCerrar: () => void
}) {
  const editar = useEditarOrientacion(id)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const texto = {
      titulo: String(f.get('titulo') ?? ''),
      descripcion: String(f.get('descripcion') ?? ''),
      queObservar: String(f.get('queObservar') ?? ''),
    }
    if (Object.values(texto).some((v) => !v.trim())) {
      setError('Complete todos los campos.')
      return
    }
    try {
      await editar.mutateAsync(texto)
      setError(null)
      onCerrar()
    } catch {
      setError('No pudimos guardar los cambios. Revise su conexión e intente de nuevo.')
    }
  }

  return (
    <Dialog abierto={abierto} onCerrar={onCerrar} eyebrow="Orientación para el aula" titulo="Editar texto">
      <form onSubmit={onSubmit} noValidate className="mt-3 flex flex-col gap-3" key={`${id}-${version}-${abierto}`}>
        <TextField label="Estrategia" name="titulo" defaultValue={valores.titulo} maxLength={120} />
        <TextArea label="Qué hacer en el aula" name="descripcion" defaultValue={valores.descripcion} rows={3} maxLength={500} />
        <TextArea label="Qué observar" name="queObservar" defaultValue={valores.queObservar} rows={2} maxLength={300} />
        <Aviso>No incluya diagnósticos, medicación ni notas clínicas: el docente no puede verlos.</Aviso>
        {error && (
          <p role="alert" className="text-[13px] text-danger">
            {error}
          </p>
        )}
        <Button type="submit" block disabled={editar.isPending}>
          {editar.isPending ? 'Guardando…' : 'Guardar cambios'}
        </Button>
      </form>
    </Dialog>
  )
}
