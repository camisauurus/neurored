import { useCallback, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ChevronRight, Download, FileText, Search } from 'lucide-react'
import type { Documento, Ficha, ItemRegistro, MotivoDocumento } from '@/api/client'
import { api, MAX_DOCUMENTO_BYTES, MAX_RESPUESTA_SESION, MAX_TITULO_DOCUMENTO } from '@/api/client'
import { ApiError } from '@/api/errors'
import { DISCIPLINAS } from '@/api/disciplinas'
import type { Disciplina } from '@/api/types'
import { CORREO_FUNDACION } from '@/app/contacto'
import { Aviso } from '@/components/ui/Aviso'
import { Button, ButtonLink } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonClass'
import { Card } from '@/components/ui/Card'
import { Chip } from '@/components/ui/Chip'
import { Dialog } from '@/components/ui/Dialog'
import { ErrorCarga } from '@/components/ui/ErrorCarga'
import { LineaTiempo } from '@/components/ui/LineaTiempo'
import { Avatar, EmptyState } from '@/components/ui/misc'
import { ProgressBar } from '@/components/ui/ProgressBar'
import { SegmentosEnlace } from '@/components/ui/Segmentos'
import { SkeletonCards } from '@/components/ui/Skeleton'
import { SelectField, TextArea, TextField } from '@/components/ui/TextField'
import { Toast } from '@/components/ui/Toast'
import { useAvisoRuta } from '@/components/ui/useAvisoRuta'
import { useUsuario } from '@/features/auth/useAuth'
import { cx } from '@/lib/cx'
import { fmtCorto, fmtCuando, fmtHora, hoyISO } from '@/lib/fechas'
import { EncabezadoTerapeuta, TituloSeccion } from './comunes'
import { useCambiarLimite, useDocumentos, useFicha, useHistorial, useNinos, useRegistrarSesion, useRegistros, useSubirDocumento } from './consultas'
import { sesionSchema } from './esquemas'
import { edad, gas, RESULTADO_CORTO } from './textos'

/** C03 — Niños y niñas vinculados (Figma 9:14312 / 10:18744). */
export function NinosPage() {
  const { data, isPending, error, refetch } = useNinos()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const [registrar, setRegistrar] = useState(false)

  const normal = (s: string) => s.toLowerCase().replace(/[.\s-]/g, '')
  const filtrados = data?.filter((f) => !q || normal(f.nino.codigo).includes(normal(q)) || normal(f.nino.inicial).startsWith(normal(q)))

  return (
    <div className="md:max-w-[720px]">
      <EncabezadoTerapeuta eyebrow="Solo ve a quienes tiene vinculados" title="Niños y niñas" />
      <div className="mb-4 flex flex-col gap-1">
        <label htmlFor="buscar-ninos" className="text-[13px] font-bold">
          Buscar
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-[14px] size-5 -translate-y-1/2 text-muted" aria-hidden />
          <input
            id="buscar-ninos"
            type="search"
            value={q}
            onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })}
            placeholder="Buscar por código o iniciales"
            className="h-[52px] w-full rounded-control border-[1.2px] border-field bg-white pr-[14px] pl-11 text-[15px] placeholder:text-subtle focus:border-primary focus:ring-2 focus:ring-primary/25 focus:outline-none"
          />
        </div>
      </div>

      {isPending ? (
        <SkeletonCards lineas={[2, 2, 2]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : filtrados && filtrados.length === 0 ? (
        <EmptyState title="Sin resultados">No encontramos a nadie con "{q}" entre sus niños y niñas vinculados.</EmptyState>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Niños y niñas vinculados">
          {filtrados?.map(({ nino, equipo, pendientes }) => (
            <li key={nino.id}>
              <Link
                to={`/terapeuta/ninos/${nino.id}`}
                className="flex items-center gap-3 rounded-card bg-white px-[14px] py-[14px] transition-colors hover:bg-white/70"
              >
                <span className="self-start">
                  <Avatar initials={nino.inicial.replace('.', '')} size={40} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] leading-snug font-bold">
                    {nino.inicial} · {edad(nino.edad)}
                  </span>
                  <span className="block text-[14px] leading-snug text-muted">
                    Código {nino.codigo} · {equipo}
                  </span>
                  {pendientes > 0 && (
                    <Chip tone="pending" className="mt-1.5">
                      {pendientes} {pendientes === 1 ? 'pendiente' : 'pendientes'}
                    </Chip>
                  )}
                </span>
                <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Button variant="secondary" block className="mt-6" onClick={() => setRegistrar(true)}>
        Registrar niño o niña
      </Button>
      <Dialog abierto={registrar} onCerrar={() => setRegistrar(false)} titulo="Registrar niño o niña">
        <p className="mt-1 text-[15px] leading-[1.45]">
          La ficha la crea administración de la fundación, después de que la familia firma el consentimiento. Así nadie ve datos de un niño o
          niña sin autorización.
        </p>
        <a href={`mailto:${CORREO_FUNDACION}?subject=Registrar%20ni%C3%B1o%20o%20ni%C3%B1a`} className={buttonClass({ block: true }, 'mt-4')}>
          Escribir a administración
        </a>
      </Dialog>
    </div>
  )
}

// ---------- Ficha (C04–C06) ----------

function useNinoId() {
  return useParams().id ?? ''
}

/** Encabezado y pestañas comunes de la ficha. */
function CabeceraFicha({ ficha, pestana, acciones }: { ficha?: Ficha; pestana: 'plan' | 'registros' | 'historial' | 'documentos'; acciones?: ReactNode }) {
  const id = useNinoId()
  const actualizado = pestana === 'plan' && ficha?.actualizado ? ` · actualizado ${fmtCuando(ficha.actualizado)}` : ''
  return (
    <>
      <EncabezadoTerapeuta
        back="/terapeuta/ninos"
        eyebrow={<>Plan terapéutico{actualizado}</>}
        title={ficha ? `${ficha.nino.inicial} · ${edad(ficha.nino.edad)}` : ' '}
      />
      <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <SegmentosEnlace
          etiqueta="Secciones de la ficha"
          items={[
            { to: `/terapeuta/ninos/${id}`, label: 'Plan', end: true },
            { to: `/terapeuta/ninos/${id}/registros`, label: 'Registros' },
            { to: `/terapeuta/ninos/${id}/historial`, label: 'Historial' },
            { to: `/terapeuta/ninos/${id}/documentos`, label: 'Documentos' },
          ]}
        />
        {acciones}
      </div>
    </>
  )
}

/** C04 — Ficha y plan vivo; C08 — sesión guardada (aviso). Figma 9:14455 / 10:18202 y 9:14647. */
export function FichaPage() {
  const id = useNinoId()
  const { data, isPending, error, refetch } = useFicha(id)
  const [aviso, cerrarAviso] = useAvisoRuta()
  const [limite, setLimite] = useState(false)

  return (
    <>
      <CabeceraFicha
        ficha={data}
        pestana="plan"
        acciones={
          <div className="grid grid-cols-2 gap-3 md:flex">
            <ButtonLink to={`/terapeuta/ninos/${id}/sesion`} size="md" className="md:px-6">
              Registrar sesión
            </ButtonLink>
            <ButtonLink to={`/terapeuta/ninos/${id}/propuesta`} variant="secondary" size="md" className="md:px-6">
              Pedir propuesta
            </ButtonLink>
          </div>
        }
      />
      {isPending ? (
        <SkeletonCards />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-6">
          <div className="flex min-w-0 flex-col gap-5 lg:flex-1">
            {data.objetivo && (
              <section aria-labelledby="objetivo">
                <TituloSeccion id="objetivo">Objetivo principal</TituloSeccion>
                <Card>
                  <h3 className="mb-2 text-[16px] font-bold">{data.objetivo.titulo}</h3>
                  <ProgressBar value={data.objetivo.diasLogrados} max={data.objetivo.metaDias} label="Avance del objetivo" />
                  <p className="mt-2 text-[13px] text-muted">
                    {[data.objetivo.gas !== undefined && `Escala GAS: ${gas(data.objetivo.gas)}`, data.objetivo.revision && `revisión ${fmtCorto(data.objetivo.revision)}`]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </Card>
              </section>
            )}

            <section aria-labelledby="estrategias">
              <TituloSeccion id="estrategias">Estrategias activas</TituloSeccion>
              {data.estrategias.length === 0 ? (
                <Card className="text-[15px] text-muted">Aún no hay estrategias activas.</Card>
              ) : (
                <>
                  <ul className="flex flex-col gap-3 md:hidden">
                    {data.estrategias.map((e) => (
                      <li key={e.id} className="rounded-card bg-white px-4 py-3">
                        <p className="text-[13px] text-muted">{e.disciplinaNombre}</p>
                        <p className="text-[16px] leading-snug font-bold">{e.titulo}</p>
                      </li>
                    ))}
                  </ul>
                  <div className="hidden rounded-card bg-white px-4 py-2 md:block">
                    <table className="w-full text-left text-[15px]">
                      <thead>
                        <tr className="border-b border-divider text-[11px] tracking-wide text-muted uppercase">
                          <th scope="col" className="py-3 pr-4 font-bold">
                            Disciplina
                          </th>
                          <th scope="col" className="py-3 pr-4 font-bold">
                            Estrategia
                          </th>
                          <th scope="col" className="py-3 font-bold">
                            Estado
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.estrategias.map((e) => (
                          <tr key={e.id} className="border-b border-divider last:border-0">
                            <td className="py-3.5 pr-4 whitespace-nowrap">{e.disciplinaNombre}</td>
                            <td className="py-3.5 pr-4">{e.titulo}</td>
                            <td className="py-3.5">
                              <Chip tone="success">Activa</Chip>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>
          </div>

          <div className="flex flex-col gap-5 lg:w-[340px] lg:shrink-0">
            <section aria-labelledby="tareas-hogar">
              <TituloSeccion id="tareas-hogar">Tareas para el hogar</TituloSeccion>
              <Card>
                <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1 text-[15px]">
                  <dt className="text-muted">Máximo semanal</dt>
                  <dd className="font-bold">
                    {data.hogar.limite} {data.hogar.limite === 1 ? 'tarea' : 'tareas'}
                  </dd>
                  <dt className="text-muted">Esta semana</dt>
                  <dd className="font-bold">
                    {data.hogar.registradasSemana} de {data.hogar.limite} registradas
                  </dd>
                  <dt className="text-muted">Último resultado</dt>
                  <dd className="font-bold">
                    {data.hogar.ultimo ? `${RESULTADO_CORTO[data.hogar.ultimo.resultado]} · ${fmtCuando(data.hogar.ultimo.fecha)}` : 'Sin registros'}
                  </dd>
                </dl>
                <button
                  type="button"
                  onClick={() => setLimite(true)}
                  className="mt-2 min-h-8 text-[15px] font-bold text-primary-strong underline underline-offset-2"
                >
                  Cambiar máximo semanal
                </button>
              </Card>
            </section>

            {data.actividad.length > 0 && (
              <section aria-labelledby="actividad" className="hidden lg:block">
                <TituloSeccion id="actividad">Actividad reciente</TituloSeccion>
                <LineaTiempo hitos={data.actividad.map(aHito)} />
              </section>
            )}
          </div>
        </div>
      )}
      {data && (
        <DialogoLimite
          abierto={limite}
          onCerrar={() => setLimite(false)}
          ninoId={id}
          actual={data.hogar.limite}
          inicial={data.nino.inicial}
        />
      )}
      <Toast mensaje={aviso} onCerrar={cerrarAviso} />
    </>
  )
}

function DialogoLimite({
  abierto,
  onCerrar,
  ninoId,
  actual,
  inicial,
}: {
  abierto: boolean
  onCerrar: () => void
  ninoId: string
  actual: number
  inicial: string
}) {
  const cambiar = useCambiarLimite(ninoId)
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const n = Number(new FormData(e.currentTarget).get('limite'))
    try {
      await cambiar.mutateAsync(n)
      onCerrar()
    } catch {
      // el aviso de error queda a la vista
    }
  }
  return (
    <Dialog abierto={abierto} onCerrar={onCerrar} titulo="Máximo semanal de tareas">
      <form onSubmit={onSubmit}>
        <p className="mt-1 text-[15px] leading-[1.45] text-muted">
          Cuántas tareas para la casa puede recibir la familia de {inicial} por semana. Nunca más de 3, para no sobrecargarla.
        </p>
        <fieldset className="mt-4 flex gap-3">
          <legend className="sr-only">Tareas por semana</legend>
          {[1, 2, 3].map((n) => (
            <label
              key={n}
              className="flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-control border-[1.2px] border-field text-[16px] font-bold has-checked:border-primary has-checked:bg-primary-soft has-checked:text-primary-strong"
            >
              <input type="radio" name="limite" value={n} defaultChecked={n === actual} className="sr-only" />
              {n}
            </label>
          ))}
        </fieldset>
        {cambiar.isError && (
          <Aviso tono="error" className="mt-3">
            No pudimos guardar el cambio. Revise su conexión e intente de nuevo.
          </Aviso>
        )}
        <Button type="submit" block className="mt-4" disabled={cambiar.isPending}>
          {cambiar.isPending ? 'Guardando…' : 'Guardar'}
        </Button>
      </form>
    </Dialog>
  )
}

function aHito(r: ItemRegistro) {
  return { id: r.id, cuando: `${fmtCuando(r.fecha)} · ${r.etiqueta}`, titulo: r.titulo, detalle: r.detalle }
}

const FILTROS: { id: 'todos' | ItemRegistro['tipo']; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'sesion', label: 'Sesiones' },
  { id: 'hogar', label: 'Hogar' },
  { id: 'escuela', label: 'Escuela' },
  { id: 'salud', label: 'Salud' },
]

/** C05 — Registros del equipo, el hogar, la escuela y salud (Figma 9:14382). */
export function RegistrosPage() {
  const id = useNinoId()
  const { data: ficha } = useFicha(id)
  const { data, isPending, error, refetch } = useRegistros(id)
  const [filtro, setFiltro] = useState<(typeof FILTROS)[number]['id']>('todos')
  const items = data?.items.filter((i) => filtro === 'todos' || i.tipo === filtro) ?? []

  return (
    <div className="md:max-w-[720px]">
      <CabeceraFicha ficha={ficha} pestana="registros" />
      <div role="group" aria-label="Filtrar registros" className="mb-5 flex flex-wrap gap-2">
        {FILTROS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filtro === f.id}
            onClick={() => setFiltro(f.id)}
            className={cx(
              'min-h-9 rounded-full px-4 text-[14px] font-bold transition-colors',
              filtro === f.id ? 'bg-primary text-white' : 'bg-primary-soft text-primary-strong hover:bg-[#dbe6f1]',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      {isPending ? (
        <SkeletonCards lineas={[3, 3]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : items.length === 0 ? (
        <EmptyState title="Sin registros">No hay registros de este tipo todavía.</EmptyState>
      ) : (
        <LineaTiempo hitos={items.map(aHito)} />
      )}
    </div>
  )
}

/** C06 — Historial (auditoría): quién cambió qué y cuándo (Figma 9:14523). */
export function HistorialPage() {
  const id = useNinoId()
  const { data: ficha } = useFicha(id)
  const { data, isPending, error, refetch } = useHistorial(id)
  return (
    <div className="md:max-w-[720px]">
      <CabeceraFicha ficha={ficha} pestana="historial" />
      {isPending ? (
        <SkeletonCards lineas={[3, 3]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <>
          <LineaTiempo
            hitos={data.eventos.map((e) => ({
              id: e.id,
              cuando: `${fmtCorto(e.fecha)}${e.fecha.includes('T') ? ` ${fmtHora(e.fecha)}` : ''} · ${e.autor}`,
              titulo: e.accion,
              detalle: e.detalle,
            }))}
          />
          <p className="mt-6 text-[14px] leading-[1.45] text-muted">Cada cambio queda registrado con autor y fecha (auditoría).</p>
        </>
      )}
    </div>
  )
}

// ---------- Documentos del caso (C21–C23) ----------

const MENSAJE_RECHAZO: Record<MotivoDocumento, string> = {
  titulo: 'Escriba un título para el documento.',
  vacio: 'El archivo está vacío.',
  muy_grande: 'El archivo supera los 10 MB.',
  no_es_pdf: 'Solo se pueden subir archivos PDF.',
  pdf_incompleto: 'El PDF parece dañado o incompleto. Vuelva a guardarlo e intente de nuevo.',
  pdf_activo: 'Este PDF tiene contenido activo (código o archivos incrustados) y no se puede subir. Imprímalo como PDF y súbalo de nuevo.',
}

/** Motivo de un rechazo de la API o de la demo, si lo hay. */
function motivoRechazo(e: unknown): MotivoDocumento | null {
  const m = e instanceof ApiError ? e.detalle?.motivo : undefined
  return typeof m === 'string' && m in MENSAJE_RECHAZO ? (m as MotivoDocumento) : null
}

function fmtTamano(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
}

/** Entrega al navegador un archivo descargado (enlace temporal a un blob; la CSP permite `blob:`). */
function guardarArchivo(nombre: string, archivo: Blob) {
  const url = URL.createObjectURL(archivo)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** C21–C23 — Documentos del caso: subir informes en PDF (cifrados en el servidor), verlos y descargarlos. */
export function DocumentosPage() {
  const id = useNinoId()
  const { data: ficha } = useFicha(id)
  const { data, isPending, error, refetch } = useDocumentos(id)
  const subir = useSubirDocumento(id)
  // Cambiar la clave vacía el selector de archivo después de subir.
  const [claveArchivo, setClaveArchivo] = useState(0)
  const [titulo, setTitulo] = useState('')
  const [archivo, setArchivo] = useState<File | null>(null)
  const [errores, setErrores] = useState<{ titulo?: string; archivo?: string; general?: string }>({})
  const [aviso, setAviso] = useState<string | null>(null)
  const [descargando, setDescargando] = useState<string | null>(null)
  const [errorDescarga, setErrorDescarga] = useState<string | null>(null)
  const cerrarAviso = useCallback(() => setAviso(null), [])

  function elegir(f: File | null) {
    setArchivo(f)
    setErrores({})
    if (f && !titulo.trim()) setTitulo(f.name.replace(/\.pdf$/i, '').slice(0, MAX_TITULO_DOCUMENTO))
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const t = titulo.trim()
    const nuevos: typeof errores = {}
    if (!t) nuevos.titulo = MENSAJE_RECHAZO.titulo
    if (!archivo) nuevos.archivo = 'Elija un archivo PDF.'
    else if (!/\.pdf$/i.test(archivo.name) && archivo.type !== 'application/pdf') nuevos.archivo = MENSAJE_RECHAZO.no_es_pdf
    else if (archivo.size > MAX_DOCUMENTO_BYTES) nuevos.archivo = MENSAJE_RECHAZO.muy_grande
    setErrores(nuevos)
    if (Object.keys(nuevos).length || !archivo) return
    try {
      await subir.mutateAsync({ titulo: t, nombre: archivo.name, archivo })
      setTitulo('')
      setArchivo(null)
      setClaveArchivo((n) => n + 1)
      setAviso('Documento subido')
    } catch (err) {
      const motivo = motivoRechazo(err)
      if (motivo === 'titulo') setErrores({ titulo: MENSAJE_RECHAZO.titulo })
      else if (motivo) setErrores({ archivo: MENSAJE_RECHAZO[motivo] })
      else
        setErrores({
          general:
            err instanceof ApiError && err.codigo === 'sin_permiso'
              ? 'No tiene permiso para subir documentos de este niño o niña.'
              : 'No pudimos subir el documento. Revise su conexión e intente de nuevo.',
        })
    }
  }

  async function descargar(d: Documento) {
    setErrorDescarga(null)
    setDescargando(d.id)
    try {
      const r = await api.terapeuta.descargarDocumento(d.id)
      guardarArchivo(r.nombre, r.archivo)
    } catch (err) {
      setErrorDescarga(
        err instanceof ApiError && err.codigo === 'no_encontrado'
          ? 'El archivo ya no está disponible en esta demostración (se pierde al recargar la página).'
          : 'No pudimos descargar el documento. Intente de nuevo.',
      )
    } finally {
      setDescargando(null)
    }
  }

  return (
    <div className="md:max-w-[720px]">
      <CabeceraFicha ficha={ficha} pestana="documentos" />
      <Card className="mb-6">
        <h3 className="mb-1 text-[16px] font-bold">Subir documento</h3>
        <p className="mb-4 text-[14px] leading-[1.45] text-muted">
          Informes de evaluación, de la escuela o de salud, en PDF de hasta 10 MB. Se guardan cifrados y solo los ve el equipo terapéutico
          con consentimiento de la familia.
        </p>
        <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
          <TextField
            label="Archivo PDF"
            name="archivo"
            type="file"
            accept="application/pdf,.pdf"
            key={claveArchivo}
            onChange={(e) => elegir(e.currentTarget.files?.[0] ?? null)}
            error={errores.archivo}
            hint={archivo ? `${archivo.name} · ${fmtTamano(archivo.size)}` : undefined}
            className="py-3 file:mr-3 file:rounded-full file:border-0 file:bg-primary-soft file:px-4 file:py-1 file:font-bold file:text-primary-strong"
          />
          <TextField
            label="Título"
            name="titulo"
            value={titulo}
            maxLength={MAX_TITULO_DOCUMENTO}
            onChange={(e) => setTitulo(e.currentTarget.value)}
            error={errores.titulo}
            hint="Por ejemplo: Informe de evaluación fonoaudiológica, marzo"
          />
          {errores.general && <Aviso tono="error">{errores.general}</Aviso>}
          <Button type="submit" block disabled={subir.isPending}>
            {subir.isPending ? 'Subiendo…' : 'Subir documento'}
          </Button>
        </form>
      </Card>

      <TituloSeccion>Documentos del caso</TituloSeccion>
      {errorDescarga && (
        <Aviso tono="error" className="mb-3">
          {errorDescarga}
        </Aviso>
      )}
      {isPending ? (
        <SkeletonCards lineas={[2, 2]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : data.documentos.length === 0 ? (
        <EmptyState title="Sin documentos">Aún no se han subido documentos de este niño o niña.</EmptyState>
      ) : (
        <ul className="flex flex-col gap-3">
          {data.documentos.map((d) => (
            <li key={d.id}>
              <Card className="flex items-center gap-3">
                <FileText aria-hidden className="size-6 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-bold">{d.titulo}</p>
                  <p className="truncate text-[13px] text-muted">
                    {d.nombre} · {fmtTamano(d.tamano)} · {fmtCorto(d.subidoEn)} {fmtHora(d.subidoEn)} · {d.autor}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => descargar(d)}
                  disabled={descargando === d.id}
                  aria-label={`Descargar ${d.titulo}`}
                >
                  <Download aria-hidden className="size-4" />
                  {descargando === d.id ? 'Descargando…' : 'Descargar'}
                </Button>
              </Card>
            </li>
          ))}
        </ul>
      )}
      <Toast mensaje={aviso} onCerrar={cerrarAviso} />
    </div>
  )
}

// ---------- Registrar sesión (C07) ----------

type Errores = Partial<Record<'fecha' | 'disciplina' | 'respuesta' | 'recomendacionCasa' | 'general', string>>

/** C07 — Registrar sesión (Figma 9:14583). Al guardar vuelve a la ficha con el aviso de C08. */
export function RegistrarSesionPage() {
  const id = useNinoId()
  const usuario = useUsuario()
  const navigate = useNavigate()
  const { data, isPending, error, refetch } = useFicha(id)
  const registrar = useRegistrarSesion(id)
  const [disciplina, setDisciplina] = useState<Disciplina | ''>('')
  const [errores, setErrores] = useState<Errores>({})
  const [respuesta, setRespuesta] = useState('')

  const disciplinaElegida =
    disciplina || (data && usuario.disciplina && data.nino.equipo.includes(usuario.disciplina) ? usuario.disciplina : data?.nino.equipo[0]) || ''
  const estrategias = data?.estrategias.filter((e) => e.disciplina === disciplinaElegida) ?? []

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!data) return
    const f = new FormData(e.currentTarget)
    const v = sesionSchema.safeParse({
      fecha: f.get('fecha'),
      disciplina: disciplinaElegida,
      objetivoId: f.get('objetivoId') || undefined,
      estrategiaId: f.get('estrategiaId') || undefined,
      respuesta,
      recomendacionCasa: f.get('recomendacionCasa'),
    })
    if (!v.success) {
      const errs: Errores = {}
      for (const i of v.error.issues) errs[i.path[0] as keyof Errores] ??= i.message
      setErrores(errs)
      return
    }
    setErrores({})
    try {
      await registrar.mutateAsync(v.data)
      navigate(`/terapeuta/ninos/${id}`, { state: { aviso: `Sesión guardada en el plan de ${data.nino.inicial}` } })
    } catch {
      setErrores({ general: 'No pudimos guardar la sesión. Revise su conexión e intente de nuevo; lo que escribió no se borró.' })
    }
  }

  return (
    <div className="md:max-w-[560px]">
      <EncabezadoTerapeuta back={`/terapeuta/ninos/${id}`} eyebrow={data ? `${data.nino.inicial} · ${edad(data.nino.edad)}` : ' '} title="Registrar sesión" />
      {isPending ? (
        <SkeletonCards lineas={[1, 1, 1, 3]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-[14px]">
          <TextField label="Fecha" name="fecha" type="date" defaultValue={hoyISO()} max={hoyISO()} required error={errores.fecha} />
          <SelectField
            label="Disciplina"
            name="disciplina"
            value={disciplinaElegida}
            onChange={(e) => setDisciplina(e.target.value as Disciplina)}
            error={errores.disciplina}
          >
            {data.nino.equipo.map((d) => (
              <option key={d} value={d}>
                {DISCIPLINAS[d].nombre}
              </option>
            ))}
          </SelectField>
          <SelectField label="Objetivo trabajado" name="objetivoId" defaultValue={data.objetivo?.id ?? ''}>
            {data.objetivos.map((o) => (
              <option key={o.id} value={o.id}>
                {o.titulo}
              </option>
            ))}
            <option value="">Otro objetivo</option>
          </SelectField>
          <SelectField label="Estrategia aplicada" name="estrategiaId" key={disciplinaElegida} defaultValue={estrategias[0]?.id ?? ''}>
            {estrategias.map((s) => (
              <option key={s.id} value={s.id}>
                {s.titulo}
              </option>
            ))}
            <option value="">Otra estrategia</option>
          </SelectField>
          <TextArea
            label="Respuesta del niño o niña"
            name="respuesta"
            value={respuesta}
            onChange={(e) => setRespuesta(e.target.value)}
            maxLength={MAX_RESPUESTA_SESION}
            rows={4}
            required
            error={errores.respuesta}
          />
          <TextArea
            label="Recomendación para casa (opcional)"
            name="recomendacionCasa"
            placeholder="Ej.: mantener la pausa antes de las tareas"
            maxLength={MAX_RESPUESTA_SESION}
            rows={3}
            hint="Solo la familia verá la recomendación después de su aprobación."
            error={errores.recomendacionCasa}
          />
          {errores.general && <Aviso tono="error">{errores.general}</Aviso>}
          <Button type="submit" block disabled={registrar.isPending}>
            {registrar.isPending ? 'Guardando…' : 'Guardar sesión'}
          </Button>
        </form>
      )}
    </div>
  )
}
