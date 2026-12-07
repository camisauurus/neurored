import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { Bell, ChevronRight, CircleHelp, Inbox, Lock, User } from 'lucide-react'
import {
  APOYOS_AULA,
  MAX_COMENTARIO_EQUIPO,
  MAX_OBSERVACION_AULA,
  PARTICIPACIONES,
  type DetalleEstudiante,
  type EstudianteResumen,
  type FilaEstudiante,
} from '@/api/client'
import type { Participacion } from '@/api/types'
import { Aviso } from '@/components/ui/Aviso'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Card, Eyebrow } from '@/components/ui/Card'
import { Chip } from '@/components/ui/Chip'
import { ErrorCarga } from '@/components/ui/ErrorCarga'
import { LineaTiempo } from '@/components/ui/LineaTiempo'
import { Avatar } from '@/components/ui/misc'
import { SkeletonCards } from '@/components/ui/Skeleton'
import { TextArea } from '@/components/ui/TextField'
import { useUsuario } from '@/features/auth/useAuth'
import { conPunto } from '@/features/familia/textos'
import { ChipsSeleccion, Confirmacion, Encabezado, Filtros, MensajeCentro, OpcionesSegmento, TituloSeccion } from '@/features/comun/comunes'
import { Cargando, DatosCuenta, FormAvisos, ListaCuenta } from '@/features/comun/CuentaComun'
import { cx } from '@/lib/cx'
import { fmtCorto, fmtCuando, fmtLargo } from '@/lib/fechas'
import { useCuentaDocente, useEstudiante, useEstudiantes, useGuardarAvisosDocente, useObservaciones, useRegistrarObservacion } from './consultas'

// ---------- piezas comunes ----------

function EncabezadoDocente(props: { eyebrow?: ReactNode; title: ReactNode; back?: string; children?: ReactNode }) {
  const { data } = useEstudiantes()
  const nuevas = data?.filas.some((f) => f.nueva) ?? false
  return <Encabezado rol="docente" campana={{ to: '/docente', etiqueta: 'Orientaciones nuevas', aviso: nuevas }} {...props} />
}

const nombreEstudiante = (n: Pick<EstudianteResumen, 'inicial' | 'curso'>) => [n.inicial, n.curso].filter(Boolean).join(' · ')
const sinPunto = (inicial: string) => inicial.replace('.', '')

function textoSinAcceso(f: { motivo?: 'vencido' | 'revocado'; sinAccesoDesde?: string }, corto = false) {
  if (!f.sinAccesoDesde) return 'Sin autorización vigente'
  if (corto) return f.motivo === 'revocado' ? 'Autorización retirada' : 'Autorización vencida'
  return f.motivo === 'revocado' ? `Autorización retirada el ${fmtCorto(f.sinAccesoDesde)}` : `Autorización vencida el ${fmtCorto(f.sinAccesoDesde)}`
}

function ChipEstado({ f, conVigente = false }: { f: FilaEstudiante; conVigente?: boolean }) {
  if (!f.acceso) return <Chip tone="danger">Sin acceso</Chip>
  if (f.nueva) return <Chip tone="success">Nueva</Chip>
  return conVigente && f.orientacion ? <Chip tone="info">Vigente</Chip> : null
}

/** Detalle de la fila en celular: "Orientación nueva: pausa de movimiento" o "Autorización vencida el 20/11". */
function detalleFila(f: FilaEstudiante, corto = false) {
  if (!f.acceso) return textoSinAcceso(f, corto)
  if (!f.orientacion) return 'Sin orientación para el aula todavía'
  if (f.nueva) return corto ? 'Orientación nueva' : `Orientación nueva: ${f.orientacion.titulo.toLowerCase()}`
  return f.orientacion.titulo
}

function TarjetaEstudiante({ f, seleccionado = false, corto = false }: { f: FilaEstudiante; seleccionado?: boolean; corto?: boolean }) {
  return (
    <Link
      to={`/docente/estudiantes/${f.nino.id}`}
      aria-current={seleccionado ? 'page' : undefined}
      className={cx(
        'flex items-center gap-3 rounded-card border-[1.5px] bg-white px-[14px] py-[14px] transition-colors hover:bg-white/70',
        seleccionado ? 'border-primary' : 'border-transparent',
      )}
    >
      <span className="self-start">
        <Avatar initials={sinPunto(f.nino.inicial)} size={40} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] leading-snug font-bold">{nombreEstudiante(f.nino)}</span>
        <span className="block text-[14px] leading-snug text-muted">{detalleFila(f, corto)}</span>
        {(f.nueva || !f.acceso) && (
          <span className="mt-1.5 block">
            <ChipEstado f={f} />
          </span>
        )}
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
    </Link>
  )
}

const normal = (s: string) => s.toLowerCase().replace(/[.\s-]/g, '')

// ---------- D01 / D07 ----------

/** D01 — Mis estudiantes (Figma 8:12887 / 11:19986). D07 si aún no hay estudiantes vinculados. */
export function EstudiantesPage() {
  const usuario = useUsuario()
  const { data, isPending, error, refetch } = useEstudiantes()
  const [params] = useSearchParams()
  const q = params.get('q') ?? ''
  const filas = data?.filas.filter((f) => !q || normal(f.nino.codigo).includes(normal(q)) || normal(f.nino.inicial).startsWith(normal(q)))
  const eyebrow = [usuario.nombreCorto, usuario.institucion].filter(Boolean).join(' · ')

  return (
    <div className="md:max-w-[880px]">
      <EncabezadoDocente eyebrow={eyebrow} title="Mis estudiantes">
        {data && data.filas.length > 0 && 'Solo aparecen estudiantes con autorización vigente de su representante legal.'}
      </EncabezadoDocente>
      {isPending ? (
        <SkeletonCards lineas={[2, 2, 2]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : data.filas.length === 0 ? (
        <MensajeCentro icono={<Inbox className="size-7" strokeWidth={1.8} />} titulo="Aún no tiene estudiantes vinculados">
          Aparecerán cuando la fundación los vincule y el representante legal autorice el acceso.
        </MensajeCentro>
      ) : !filas?.length ? (
        <MensajeCentro icono={<Inbox className="size-7" strokeWidth={1.8} />} titulo="Sin resultados">
          No encontramos a nadie con "{q}" entre sus estudiantes.{' '}
          <Link to="/docente" className="font-bold text-primary-strong underline underline-offset-2">
            Ver todos
          </Link>
        </MensajeCentro>
      ) : (
        <>
          <ul className="flex flex-col gap-3 md:hidden" aria-label="Estudiantes">
            {filas.map((f) => (
              <li key={f.nino.id}>
                <TarjetaEstudiante f={f} />
              </li>
            ))}
          </ul>
          <div className="hidden rounded-card bg-white px-4 pb-2 md:block">
            <table className="w-full text-left text-[14px]">
              <caption className="sr-only">Estudiantes vinculados</caption>
              <thead>
                <tr className="border-b border-divider text-[11px] font-bold tracking-wide text-muted uppercase">
                  <th scope="col" className="py-4 pr-3 font-bold">Estudiante</th>
                  <th scope="col" className="py-4 pr-3 font-bold">Curso</th>
                  <th scope="col" className="py-4 pr-3 font-bold">Orientación vigente</th>
                  <th scope="col" className="py-4 pr-3 font-bold">Estado</th>
                  <th scope="col" className="w-10 py-4">
                    <span className="sr-only">Abrir</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.nino.id} className="border-b border-divider last:border-0">
                    <td className="py-3 pr-3">
                      <Link to={`/docente/estudiantes/${f.nino.id}`} className="flex items-center gap-3 hover:underline">
                        <Avatar initials={sinPunto(f.nino.inicial)} size={32} />
                        <span>
                          <span className="block font-bold">{f.nino.inicial}</span>
                          <span className="block text-[12px] text-muted">Código {f.nino.codigo}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="py-3 pr-3">{f.nino.curso ?? '—'}</td>
                    <td className="py-3 pr-3">{f.acceso && f.orientacion ? f.orientacion.titulo : '—'}</td>
                    <td className="py-3 pr-3">
                      <ChipEstado f={f} conVigente />
                    </td>
                    <td className="py-3">
                      <Link
                        to={`/docente/estudiantes/${f.nino.id}`}
                        tabIndex={-1}
                        aria-hidden
                        className="flex size-8 items-center justify-center rounded-full bg-canvas text-ink hover:bg-primary-soft"
                      >
                        <ChevronRight className="size-4" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

// ---------- D02 / D06 ----------

function SinAcceso({ d }: { d: Extract<DetalleEstudiante, { acceso: false }> }) {
  const que = d.motivo === 'revocado' ? `retiró la autorización el ${fmtCorto(d.desde)}` : `venció el ${fmtCorto(d.desde)}`
  return (
    <MensajeCentro
      icono={<Lock className="size-7" strokeWidth={1.8} />}
      titulo={`No tiene acceso a la información de ${d.nino.inicial}`}
      acciones={
        <ButtonLink to="/docente" variant="secondary" block>
          Volver a mis estudiantes
        </ButtonLink>
      }
    >
      {d.motivo === 'revocado'
        ? `El representante legal ${que}. Si la vuelve a dar, verá de nuevo las orientaciones.`
        : `La autorización del representante legal ${que}. Cuando la renueve, verá de nuevo las orientaciones.`}
    </MensajeCentro>
  )
}

/** Lista lateral de estudiantes en escritorio (D02 escritorio). */
function ListaLateral({ actual }: { actual: string }) {
  const { data } = useEstudiantes()
  if (!data?.filas.length) return null
  return (
    <nav aria-label="Mis estudiantes" className="hidden w-[272px] shrink-0 lg:block">
      <ul className="flex flex-col gap-2">
        {data.filas.map((f) => (
          <li key={f.nino.id}>
            <TarjetaEstudiante f={f} seleccionado={f.nino.id === actual} corto />
          </li>
        ))}
      </ul>
    </nav>
  )
}

const minutos = (n: number) => `${n} ${n === 1 ? 'minuto' : 'minutos'}`

/** D02 — Orientación para el aula (Figma 8:12946 / 11:19896); D06 si la autorización venció. */
export function EstudiantePage() {
  const id = useParams().id ?? ''
  const { data, isPending, error, refetch } = useEstudiante(id)
  const titulo = !data ? ' ' : data.acceso ? 'Orientación para el aula' : nombreEstudiante(data.nino)
  const eyebrow = data?.acceso ? (
    <>
      <span className="hidden md:inline">Mis estudiantes · </span>
      {nombreEstudiante(data.nino)}
    </>
  ) : undefined

  return (
    <div className="md:max-w-[1040px]">
      <EncabezadoDocente back="/docente" eyebrow={eyebrow} title={titulo} />
      <div className="flex gap-5">
        <ListaLateral actual={id} />
        <div className="min-w-0 flex-1 md:max-w-[640px] lg:max-w-none">
          {isPending ? (
            <SkeletonCards lineas={[4, 2, 2]} />
          ) : error ? (
            <ErrorCarga error={error} reintentar={refetch} />
          ) : !data.acceso ? (
            <SinAcceso d={data} />
          ) : (
            <div className="flex flex-col gap-3">
              {data.orientacion ? (
                <>
                  <Card className="md:p-5">
                    <Eyebrow>Estrategia vigente</Eyebrow>
                    <h2 className="mt-1 text-[19px] leading-snug font-bold md:text-[22px]">{data.orientacion.titulo}</h2>
                    <p className="mt-1.5 text-[16px] leading-[1.5]">{data.orientacion.descripcion}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Chip tone="success">
                        Aprobada por {data.orientacion.aprobadaPor}
                        {data.orientacion.aprobadaEn ? ` el ${fmtCorto(data.orientacion.aprobadaEn)}` : ''}
                      </Chip>
                      {data.orientacion.duracionMin && <Chip tone="info">{minutos(data.orientacion.duracionMin)}</Chip>}
                    </div>
                  </Card>
                  <Card tone="soft">
                    <Eyebrow>Qué observar</Eyebrow>
                    <p className="mt-1 text-[15px] leading-[1.5]">{data.orientacion.queObservar}</p>
                  </Card>
                </>
              ) : (
                <Card>
                  <p className="text-[16px] font-bold">Aún no hay una orientación para el aula</p>
                  <p className="mt-1 text-[15px] leading-[1.5] text-muted">
                    Le avisaremos cuando la terapeuta apruebe una. Mientras tanto, puede contar cómo le fue hoy.
                  </p>
                </Card>
              )}
              <div className="flex gap-2.5 rounded-control bg-divider px-4 py-3 text-[14px] leading-[1.45]">
                <Lock className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                <p>
                  No ve diagnósticos ni medicación.
                  {data.autorizadoHasta ? ` Acceso autorizado por el representante legal hasta ${fmtLargo(data.autorizadoHasta)}.` : ''}
                </p>
              </div>
              <ButtonLink to={`/docente/estudiantes/${id}/observacion`} className="mt-1 md:self-start">
                Registrar observación de hoy
              </ButtonLink>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ---------- D03 / D04 ----------

interface ErroresObs {
  participacion?: string
  comoSeRegulo?: string
  general?: string
}

/** D03 — Registrar observación (Figma 8:12996 / 11:20074). */
export function ObservacionPage() {
  const id = useParams().id ?? ''
  const navigate = useNavigate()
  const { data, isPending, error, refetch } = useEstudiante(id)
  const registrar = useRegistrarObservacion(id)
  const [participacion, setParticipacion] = useState<Participacion | ''>('')
  const [apoyos, setApoyos] = useState<string[]>([])
  const [texto, setTexto] = useState('')
  const [comentario, setComentario] = useState('')
  const [errores, setErrores] = useState<ErroresObs>({})

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const errs: ErroresObs = {}
    if (!participacion) errs.participacion = 'Elija cómo fue su participación.'
    if (!texto.trim()) errs.comoSeRegulo = 'Cuente brevemente cómo se reguló.'
    setErrores(errs)
    if (!participacion || errs.comoSeRegulo) return
    try {
      const r = await registrar.mutateAsync({ participacion, apoyos, comoSeRegulo: texto, comentario })
      navigate(`/docente/estudiantes/${id}/enviada`, { replace: true, state: { terapeuta: r.terapeuta } })
    } catch {
      setErrores({ general: 'No pudimos enviar la observación. Revise su conexión e intente de nuevo; lo que escribió no se borró.' })
    }
  }

  const eyebrow = data?.acceso ? (
    <>
      <span className="hidden md:inline">Mis estudiantes · </span>
      {nombreEstudiante(data.nino)} · hoy
    </>
  ) : undefined

  return (
    <div className="md:max-w-[880px]">
      <EncabezadoDocente back={`/docente/estudiantes/${id}`} eyebrow={eyebrow} title={data && !data.acceso ? nombreEstudiante(data.nino) : 'Registrar observación'} />
      {isPending ? (
        <SkeletonCards lineas={[1, 2, 3, 2]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : !data.acceso ? (
        <SinAcceso d={data} />
      ) : (
        <form onSubmit={onSubmit} noValidate className="grid gap-[18px] md:grid-cols-2 md:gap-x-5">
          <div className="flex flex-col gap-[18px]">
            <div>
              <OpcionesSegmento
                etiqueta="Participación"
                nombre="participacion"
                opciones={PARTICIPACIONES}
                valor={participacion as Participacion}
                onCambiar={(v) => {
                  setParticipacion(v)
                  setErrores((x) => ({ ...x, participacion: undefined }))
                }}
              />
              {errores.participacion && <p className="mt-1 text-[13px] text-danger">{errores.participacion}</p>}
            </div>
            <ChipsSeleccion etiqueta="Apoyos que usó" nombre="apoyos" opciones={APOYOS_AULA} elegidos={apoyos} onCambiar={setApoyos} />
            <p className="hidden text-[13px] text-muted md:mt-auto md:block">La observación llega al plan y a la terapeuta responsable.</p>
          </div>
          <div className="flex flex-col gap-[18px]">
            <TextArea
              label="¿Cómo se reguló?"
              name="comoSeRegulo"
              value={texto}
              onChange={(e) => {
                setTexto(e.target.value)
                if (errores.comoSeRegulo) setErrores((x) => ({ ...x, comoSeRegulo: undefined }))
              }}
              maxLength={MAX_OBSERVACION_AULA}
              rows={3}
              required
              error={errores.comoSeRegulo}
            />
            <TextArea
              label="Comentario para el equipo (opcional)"
              name="comentario"
              value={comentario}
              onChange={(e) => setComentario(e.target.value)}
              placeholder="Algo que la terapeuta deba saber"
              maxLength={MAX_COMENTARIO_EQUIPO}
              rows={2}
              className="min-h-20"
            />
            {errores.general && <Aviso tono="error">{errores.general}</Aviso>}
            <div className="flex flex-col gap-3 md:flex-row md:justify-end">
              <span className="hidden md:contents">
                <ButtonLink to={`/docente/estudiantes/${id}`} variant="secondary">
                  Cancelar
                </ButtonLink>
              </span>
              <Button type="submit" block className="md:w-auto" disabled={registrar.isPending}>
                {registrar.isPending ? 'Enviando…' : 'Enviar al equipo'}
              </Button>
            </div>
            <p className="text-[13px] text-muted md:hidden">La observación llega al plan y a la terapeuta responsable.</p>
          </div>
        </form>
      )}
    </div>
  )
}

/** D04 — Observación enviada (Figma 8:13137). */
export function ObservacionEnviadaPage() {
  const id = useParams().id ?? ''
  const usuario = useUsuario()
  const terapeuta = (useLocation().state as { terapeuta?: string | null } | null)?.terapeuta
  const { data } = useEstudiante(id)
  const nino = data?.nino.inicial ?? 'el estudiante'
  return (
    <div className="md:max-w-[560px]">
      <EncabezadoDocente back={`/docente/estudiantes/${id}`} eyebrow={data ? nombreEstudiante(data.nino) : ' '} title="Observación enviada" />
      <Confirmacion titulo={`Gracias, ${usuario.nombre.split(' ')[0]}`}>
        {conPunto(`Su observación llegó al plan de ${nino} y ${terapeuta ? `a la terapeuta ${terapeuta}` : 'a la terapeuta responsable'}`)}
      </Confirmacion>
      <div className="mt-6 flex flex-col gap-3">
        <ButtonLink to="/docente">Volver a mis estudiantes</ButtonLink>
        <ButtonLink to="/docente/observaciones" variant="secondary">
          Ver mis observaciones
        </ButtonLink>
      </div>
    </div>
  )
}

// ---------- D05 ----------

/** D05 — Mis observaciones (Figma 8:13048). */
export function ObservacionesPage() {
  const { data, isPending, error, refetch } = useObservaciones()
  const [filtro, setFiltro] = useState('todos')
  const iniciales = [...new Set(data?.map((o) => o.inicial) ?? [])]
  const lista = data?.filter((o) => filtro === 'todos' || o.inicial === filtro) ?? []

  return (
    <div className="md:max-w-[720px]">
      <EncabezadoDocente eyebrow="Enviadas al equipo" title="Mis observaciones" />
      {isPending ? (
        <SkeletonCards lineas={[2, 2, 2]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : data.length === 0 ? (
        <MensajeCentro icono={<Inbox className="size-7" strokeWidth={1.8} />} titulo="Aún no envía observaciones">
          Cuando registre cómo le fue a un estudiante, la verá aquí.
        </MensajeCentro>
      ) : (
        <>
          {iniciales.length > 1 && (
            <div className="mb-4">
              <Filtros
                etiqueta="Mostrar"
                opciones={[{ id: 'todos', label: 'Todos' }, ...iniciales.map((i) => ({ id: i, label: i }))]}
                valor={filtro}
                onCambiar={setFiltro}
              />
            </div>
          )}
          <div className="md:rounded-card md:bg-white md:p-5">
            <LineaTiempo
              hitos={lista.map((o) => ({
                id: o.id,
                cuando: `${fmtCuando(o.fecha, false)} · ${o.inicial}`,
                titulo: o.titulo,
                detalle: o.detalle,
              }))}
            />
          </div>
        </>
      )}
    </div>
  )
}

// ---------- D08 ----------

function useEyebrowCuenta() {
  const u = useUsuario()
  return [u.nombre, u.cargo].filter(Boolean).join(' · ')
}

/** D08 — Mi cuenta (Figma 8:13213). */
export function CuentaDocentePage() {
  return (
    <div className="md:max-w-[720px]">
      <EncabezadoDocente eyebrow={useEyebrowCuenta()} title="Mi cuenta" />
      <ListaCuenta
        opciones={[
          { to: '/docente/cuenta/datos', icono: <User className="size-5" strokeWidth={1.8} />, titulo: 'Mis datos', detalle: 'Correo y colegio' },
          {
            to: '/docente/cuenta/notificaciones',
            icono: <Bell className="size-5" strokeWidth={1.8} />,
            titulo: 'Notificaciones',
            detalle: 'Nuevas orientaciones para el aula',
          },
          { to: '/docente/cuenta/ayuda', icono: <CircleHelp className="size-5" strokeWidth={1.8} />, titulo: 'Ayuda', detalle: 'Preguntas frecuentes' },
        ]}
      />
    </div>
  )
}

export function DatosDocentePage() {
  const q = useCuentaDocente()
  return (
    <div className="md:max-w-[560px]">
      <EncabezadoDocente back="/docente/cuenta" eyebrow={useEyebrowCuenta()} title="Mis datos" />
      <Cargando q={q} lineas={[3]}>
        {({ usuario }) => (
          <DatosCuenta
            filas={[
              ['Nombre', usuario.nombre],
              ['Correo', usuario.email],
              ['Colegio', usuario.institucion ?? 'Sin colegio registrado'],
              ['Cargo', usuario.cargo ?? '—'],
            ]}
          />
        )}
      </Cargando>
    </div>
  )
}

export function AvisosDocentePage() {
  const q = useCuentaDocente()
  const guardar = useGuardarAvisosDocente()
  return (
    <div className="md:max-w-[560px]">
      <EncabezadoDocente back="/docente/cuenta" eyebrow={useEyebrowCuenta()} title="Notificaciones">
        Le avisamos por correo.
      </EncabezadoDocente>
      <Cargando q={q}>
        {({ notificaciones }) => (
          <FormAvisos
            opciones={[
              {
                id: 'orientaciones',
                titulo: 'Nuevas orientaciones para el aula',
                detalle: 'Cuando la terapeuta aprueba una estrategia para alguno de sus estudiantes.',
              },
            ]}
            valores={notificaciones}
            guardar={(v) => guardar.mutateAsync(v)}
          />
        )}
      </Cargando>
    </div>
  )
}

const PREGUNTAS: { p: string; r: string }[] = [
  {
    p: '¿Por qué no veo a todos mis estudiantes del PIE?',
    r: 'Solo aparecen quienes la fundación vinculó con usted y cuyo representante legal autorizó el acceso. Si falta alguien, escriba a administración de la fundación.',
  },
  {
    p: '¿Por qué no veo diagnósticos ni medicación?',
    r: 'El representante legal autoriza solo las estrategias para el aula. Así se protege la información de salud del niño o niña.',
  },
  {
    p: '¿Quién lee mis observaciones?',
    r: 'La terapeuta responsable y el equipo que atiende al estudiante. La familia no ve sus comentarios para el equipo.',
  },
  {
    p: '¿Qué pasa cuando vence una autorización?',
    r: 'El estudiante sigue en su lista con la etiqueta "Sin acceso" y no puede ver sus orientaciones hasta que el representante legal la renueve.',
  },
]

export function AyudaDocentePage() {
  return (
    <div className="md:max-w-[640px]">
      <EncabezadoDocente back="/docente/cuenta" eyebrow={useEyebrowCuenta()} title="Ayuda" />
      <TituloSeccion>Preguntas frecuentes</TituloSeccion>
      <div className="flex flex-col gap-3">
        {PREGUNTAS.map((x) => (
          <details key={x.p} className="group rounded-card bg-white p-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[16px] font-bold">
              {x.p}
              <ChevronRight className="size-5 shrink-0 text-muted transition-transform group-open:rotate-90" aria-hidden />
            </summary>
            <p className="mt-2 text-[15px] leading-[1.5] text-muted">{x.r}</p>
          </details>
        ))}
      </div>
    </div>
  )
}
