import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { Bell, ChevronRight, ClipboardList, GraduationCap, House, Inbox, Search, Sparkles, User } from 'lucide-react'
import {
  MAX_INDICACION,
  TIPOS_INDICACION,
  type FilaIndicacion,
  type HitoEvolucion,
  type PeriodoEvolucion,
  type ResultadoIndicacion,
} from '@/api/client'
import type { TipoIndicacion } from '@/api/types'
import { Aviso } from '@/components/ui/Aviso'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Chip } from '@/components/ui/Chip'
import { ErrorCarga } from '@/components/ui/ErrorCarga'
import { LineaTiempo } from '@/components/ui/LineaTiempo'
import { ListRow } from '@/components/ui/ListRow'
import { Avatar } from '@/components/ui/misc'
import { ProgressBar } from '@/components/ui/ProgressBar'
import { SkeletonCards } from '@/components/ui/Skeleton'
import { TextArea, TextField } from '@/components/ui/TextField'
import { useUsuario } from '@/features/auth/useAuth'
import { Cifra, Confirmacion, Encabezado, MensajeCentro, OpcionesSegmento, SegmentoBotones, TituloSeccion } from '@/features/comun/comunes'
import { Cargando, DatosCuenta, FormAvisos, ListaCuenta } from '@/features/comun/CuentaComun'
import { fmtCorto, fmtCuando, fmtLargo, hoyISO } from '@/lib/fechas'
import { useCuentaSalud, useEvolucion, useGuardarAvisosSalud, useIndicaciones, usePacientes, useRegistrarIndicacion } from './consultas'

// ---------- piezas comunes ----------

function EncabezadoSalud(props: { eyebrow?: ReactNode; title: ReactNode; back?: string; children?: ReactNode }) {
  const { data } = useIndicaciones()
  const enRevision = data?.some((i) => i.estado === 'en_revision') ?? false
  return <Encabezado rol="salud" campana={{ to: '/salud/indicaciones', etiqueta: 'Mis indicaciones', aviso: enRevision }} {...props} />
}

function useEyebrowProfesional() {
  const u = useUsuario()
  return [u.nombreCorto, u.cargo].filter(Boolean).join(' · ')
}

const anios = (n: number) => `${n} ${n === 1 ? 'año' : 'años'}`
const normal = (s: string) => s.toLowerCase().replace(/[.\s-]/g, '')

// ---------- E01 / E06 ----------

/** E01 — Mis pacientes (Figma 8:13574 / 11:20407). E06 si aún no hay pacientes vinculados. */
export function PacientesPage() {
  const eyebrow = useEyebrowProfesional()
  const { data, isPending, error, refetch } = usePacientes()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const filas = data?.filas.filter((f) => !q || normal(f.nino.codigo).includes(normal(q)) || normal(f.nino.inicial).startsWith(normal(q)))

  return (
    <div className="md:max-w-[720px]">
      <EncabezadoSalud eyebrow={eyebrow} title="Mis pacientes" />
      {isPending ? (
        <SkeletonCards lineas={[2, 2]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : data.filas.length === 0 ? (
        <MensajeCentro icono={<Inbox className="size-7" strokeWidth={1.8} />} titulo="Aún no tiene pacientes vinculados">
          Aparecerán cuando la fundación los vincule y el representante legal autorice el acceso.
        </MensajeCentro>
      ) : (
        <>
          <div className="mb-4 flex flex-col gap-1">
            <label htmlFor="buscar-pacientes" className="text-[13px] font-bold">
              Buscar
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-[14px] size-5 -translate-y-1/2 text-muted" aria-hidden />
              <input
                id="buscar-pacientes"
                type="search"
                value={q}
                onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })}
                placeholder="Buscar por código o iniciales"
                className="h-[52px] w-full rounded-control border-[1.2px] border-field bg-white pr-[14px] pl-11 text-[15px] placeholder:text-subtle focus:border-primary focus:ring-2 focus:ring-primary/25 focus:outline-none"
              />
            </div>
          </div>
          {!filas?.length ? (
            <MensajeCentro icono={<Search className="size-7" strokeWidth={1.8} />} titulo="Sin resultados">
              No encontramos a nadie con "{q}" entre sus pacientes.
            </MensajeCentro>
          ) : (
            <ul className="flex flex-col gap-3" aria-label="Pacientes">
              {filas.map((f) => (
                <li key={f.nino.id}>
                  <Link
                    to={`/salud/pacientes/${f.nino.id}`}
                    className="flex items-center gap-3 rounded-card bg-white px-[14px] py-[14px] transition-colors hover:bg-white/70"
                  >
                    <span className="self-start">
                      <Avatar initials={f.nino.inicial.replace('.', '')} size={40} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[16px] leading-snug font-bold">
                        {f.nino.inicial} · {anios(f.nino.edad)}
                      </span>
                      <span className="block text-[14px] leading-snug text-muted">
                        {f.proximoControl ? `Próximo control ${fmtCorto(f.proximoControl)}` : 'Sin control agendado'}
                        {f.disciplinas > 1 ? ` · ${f.disciplinas} disciplinas` : ''}
                      </span>
                      {f.novedades && (
                        <Chip tone="info" className="mt-1.5">
                          Novedades
                        </Chip>
                      )}
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

// ---------- E02 ----------

const PERIODOS: { id: PeriodoEvolucion; label: string; texto: string }[] = [
  { id: '30', label: '30 días', texto: 'últimos 30 días' },
  { id: '90', label: '3 meses', texto: 'últimos 3 meses' },
  { id: 'todo', label: 'Desde el inicio', texto: 'desde el inicio' },
]

const FUENTE: Record<HitoEvolucion['fuente'], string> = { terapia: 'Terapia', hogar: 'Hogar', escuela: 'Escuela' }

function hitos(xs: HitoEvolucion[], conFuente: boolean) {
  return xs.map((h) => ({
    id: h.id,
    cuando: [fmtCuando(h.fecha, false), conFuente ? (h.area ?? FUENTE[h.fuente]) : h.etiqueta].filter(Boolean).join(' · '),
    titulo: h.titulo,
  }))
}

function ColumnaFuente({ titulo, xs }: { titulo: string; xs: HitoEvolucion[] }) {
  return (
    <Card>
      <TituloSeccion>{titulo}</TituloSeccion>
      {xs.length ? <LineaTiempo hitos={hitos(xs, false)} /> : <p className="text-[14px] text-muted">Sin registros en el periodo.</p>}
    </Card>
  )
}

const conSigno = (n: number) => (n > 0 ? `+${n}` : String(n))

/** E02 — Evolución integral (Figma 8:13345 / 11:20559). */
export function EvolucionPage() {
  const id = useParams().id ?? ''
  const [periodo, setPeriodo] = useState<PeriodoEvolucion>('30')
  const { data, isPending, error, refetch } = useEvolucion(id, periodo)
  const texto = PERIODOS.find((p) => p.id === periodo)!.texto
  const eyebrow = data ? (
    <>
      <span className="hidden md:inline">Mis pacientes · </span>
      {data.nino.inicial} · {anios(data.nino.edad)} · {texto}
    </>
  ) : (
    ' '
  )

  return (
    <div className="md:max-w-[1040px]">
      <EncabezadoSalud back="/salud" eyebrow={eyebrow} title="Evolución integral" />
      {isPending ? (
        <SkeletonCards lineas={[1, 2, 2, 3]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="hidden md:block">
              <SegmentoBotones etiqueta="Periodo" opciones={PERIODOS} valor={periodo} onCambiar={setPeriodo} />
            </div>
            <ButtonLink to={`/salud/pacientes/${id}/indicacion`} block className="md:w-auto">
              Registrar indicación
            </ButtonLink>
          </div>

          {data.objetivo && (
            <section aria-labelledby="objetivo" className="md:order-last">
              <TituloSeccion id="objetivo">Objetivo principal</TituloSeccion>
              <Card>
                <p className="mb-2.5 text-[16px] font-bold">{data.objetivo.titulo}</p>
                <ProgressBar value={data.objetivo.diasLogrados} max={data.objetivo.metaDias} label="Avance del objetivo principal" />
                <p className="mt-2 text-[13px] text-muted">
                  {data.objetivo.diasLogrados} de {data.objetivo.metaDias} días
                  {data.objetivo.gas !== undefined ? ` · Escala GAS: ${conSigno(data.objetivo.gas)}` : ''}
                </p>
              </Card>
            </section>
          )}

          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Resumen del periodo">
            <Cifra valor={data.stats.sesiones} etiqueta="Sesiones de terapia" Icono={Sparkles} />
            <Cifra
              valor={data.stats.tareasPositivasPct === null ? '—' : `${data.stats.tareasPositivasPct}%`}
              etiqueta="Tareas del hogar con resultado positivo"
              Icono={House}
            />
            <Cifra valor={data.stats.observaciones} etiqueta="Observaciones del aula" Icono={GraduationCap} />
            <Cifra
              valor={data.stats.indicacionesVigentes}
              etiqueta={data.stats.indicacionesVigentes === 1 ? 'Indicación vigente' : 'Indicaciones vigentes'}
              Icono={ClipboardList}
            />
          </ul>

          <section aria-labelledby="reciente" className="md:hidden">
            <TituloSeccion id="reciente">Lo más reciente</TituloSeccion>
            {data.reciente.length ? (
              <LineaTiempo hitos={hitos(data.reciente, true)} />
            ) : (
              <p className="text-[14px] text-muted">Sin registros en el periodo.</p>
            )}
          </section>
          <div className="hidden gap-3 md:grid md:grid-cols-3">
            <ColumnaFuente titulo="Terapia" xs={data.terapia} />
            <ColumnaFuente titulo="Hogar" xs={data.hogar} />
            <ColumnaFuente titulo="Escuela" xs={data.escuela} />
          </div>
        </div>
      )}
    </div>
  )
}

// ---------- E03 / E04 ----------

interface ErroresInd {
  tipo?: string
  detalle?: string
  vigenteDesde?: string
  proximoControl?: string
  general?: string
}

/** E03 — Registrar indicación (Figma 8:13426). */
export function IndicacionPage() {
  const id = useParams().id ?? ''
  const navigate = useNavigate()
  const { data, isPending, error, refetch } = useEvolucion(id, '30')
  const registrar = useRegistrarIndicacion(id)
  const [tipo, setTipo] = useState<TipoIndicacion | ''>('')
  const [errores, setErrores] = useState<ErroresInd>({})

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const detalle = String(f.get('detalle') ?? '').trim()
    const vigenteDesde = String(f.get('vigenteDesde') ?? '')
    const proximoControl = String(f.get('proximoControl') ?? '') || undefined
    const errs: ErroresInd = {}
    if (!tipo) errs.tipo = 'Elija el tipo de indicación.'
    if (!detalle) errs.detalle = 'Escriba la indicación.'
    if (!vigenteDesde) errs.vigenteDesde = 'Elija desde cuándo rige.'
    if (tipo === 'control' && !proximoControl) errs.proximoControl = 'Elija la fecha del control.'
    if (proximoControl && vigenteDesde && proximoControl < vigenteDesde) errs.proximoControl = 'El control debe ser después de la fecha de inicio.'
    setErrores(errs)
    if (!tipo || Object.keys(errs).length) return
    try {
      const r = await registrar.mutateAsync({ tipo, detalle, vigenteDesde, proximoControl })
      navigate(`/salud/pacientes/${id}/indicacion/guardada`, { replace: true, state: { resultado: r } })
    } catch {
      setErrores({ general: 'No pudimos guardar la indicación. Revise su conexión e intente de nuevo; lo que escribió no se borró.' })
    }
  }

  return (
    <div className="md:max-w-[560px]">
      <EncabezadoSalud
        back={`/salud/pacientes/${id}`}
        eyebrow={data ? `${data.nino.inicial} · ${anios(data.nino.edad)}` : ' '}
        title="Registrar indicación"
      />
      {isPending ? (
        <SkeletonCards lineas={[1, 3, 1, 1]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-[18px]">
          <div>
            <OpcionesSegmento
              etiqueta="Tipo"
              nombre="tipo"
              opciones={TIPOS_INDICACION}
              valor={tipo as TipoIndicacion}
              onCambiar={(v) => {
                setTipo(v)
                setErrores((x) => ({ ...x, tipo: undefined }))
              }}
            />
            {errores.tipo && <p className="mt-1 text-[13px] text-danger">{errores.tipo}</p>}
          </div>
          <TextArea label="Detalle" name="detalle" maxLength={MAX_INDICACION} rows={3} required error={errores.detalle} />
          <TextField label="Vigente desde" name="vigenteDesde" type="date" defaultValue={hoyISO()} required error={errores.vigenteDesde} />
          <TextField
            label={tipo === 'control' ? 'Próximo control' : 'Próximo control (opcional)'}
            name="proximoControl"
            type="date"
            min={hoyISO()}
            error={errores.proximoControl}
          />
          <Aviso>El Orquestador revisará si choca con estrategias activas. Si es así, la familia la verá solo después de la revisión de la terapeuta.</Aviso>
          {errores.general && <Aviso tono="error">{errores.general}</Aviso>}
          <Button type="submit" block disabled={registrar.isPending}>
            {registrar.isPending ? 'Guardando…' : 'Guardar indicación'}
          </Button>
        </form>
      )}
    </div>
  )
}

/** E04 — Indicación registrada, con el aviso del Orquestador si hay posible conflicto (Figma 8:13528). */
export function IndicacionGuardadaPage() {
  const id = useParams().id ?? ''
  const r = (useLocation().state as { resultado?: ResultadoIndicacion } | null)?.resultado
  const { data } = useEvolucion(id, '30')
  return (
    <div className="md:max-w-[560px]">
      <EncabezadoSalud
        back={`/salud/pacientes/${id}`}
        eyebrow={data ? `${data.nino.inicial} · ${anios(data.nino.edad)}` : ' '}
        title="Indicación registrada"
      />
      <Confirmacion titulo="Indicación guardada">Quedó asociada a usted con fecha {fmtLargo(r?.fecha ?? hoyISO())}.</Confirmacion>
      {r?.conflicto ? (
        <Aviso tono="alerta" titulo="Posible conflicto" className="mt-5">
          Puede chocar con la estrategia "{r.conflicto.estrategia}". Avisamos a {r.conflicto.terapeuta} para que lo revise; la familia la
          verá después de esa revisión.
        </Aviso>
      ) : r ? (
        <Aviso tono="exito" className="mt-5">
          No encontramos conflictos con las estrategias activas. La familia ya puede verla.
        </Aviso>
      ) : null}
      <div className="mt-6 flex flex-col gap-3">
        <ButtonLink to={`/salud/pacientes/${id}`}>Volver a la evolución</ButtonLink>
        <ButtonLink to="/salud/indicaciones" variant="secondary">
          Ver mis indicaciones
        </ButtonLink>
      </div>
    </div>
  )
}

// ---------- E05 ----------

const TIPO_TEXTO: Record<TipoIndicacion, string> = { medicacion: 'Medicación', control: 'Control', recomendacion: 'Recomendación' }

function detalleIndicacion(i: FilaIndicacion) {
  if (i.tipo === 'control' && i.proximoControl) return `Próximo control ${fmtLargo(i.proximoControl)}`
  return [i.titulo, i.vigenteDesde && `desde ${fmtCorto(i.vigenteDesde)}`].filter(Boolean).join(' · ')
}

/** E05 — Mis indicaciones (Figma 8:13276). */
export function IndicacionesPage() {
  const eyebrow = useEyebrowProfesional()
  const { data, isPending, error, refetch } = useIndicaciones()
  return (
    <div className="md:max-w-[720px]">
      <EncabezadoSalud eyebrow={eyebrow} title="Mis indicaciones" />
      {isPending ? (
        <SkeletonCards lineas={[2, 2, 2]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : data.length === 0 ? (
        <MensajeCentro icono={<ClipboardList className="size-7" strokeWidth={1.8} />} titulo="Aún no registra indicaciones">
          Las indicaciones que registre desde la evolución de un paciente aparecerán aquí.
        </MensajeCentro>
      ) : (
        <ul className="flex flex-col gap-3">
          {data.map((i) => (
            <li key={i.id}>
              <ListRow
                to={`/salud/pacientes/${i.ninoId}`}
                icon={<ClipboardList className="size-5" strokeWidth={1.8} />}
                title={`${i.inicial} · ${TIPO_TEXTO[i.tipo]}`}
                detail={detalleIndicacion(i)}
                chip={i.estado === 'en_revision' ? <Chip tone="pending">En revisión</Chip> : <Chip tone="success">Vigente</Chip>}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ---------- E07 ----------

/** E07 — Mi cuenta (Figma 8:13630). */
export function CuentaSaludPage() {
  return (
    <div className="md:max-w-[720px]">
      <EncabezadoSalud eyebrow={useEyebrowProfesional()} title="Mi cuenta" />
      <ListaCuenta
        opciones={[
          { to: '/salud/cuenta/datos', icono: <User className="size-5" strokeWidth={1.8} />, titulo: 'Mis datos', detalle: 'Correo y centro de salud' },
          {
            to: '/salud/cuenta/notificaciones',
            icono: <Bell className="size-5" strokeWidth={1.8} />,
            titulo: 'Notificaciones',
            detalle: 'Revisión de mis indicaciones',
          },
        ]}
      />
    </div>
  )
}

export function DatosSaludPage() {
  const q = useCuentaSalud()
  return (
    <div className="md:max-w-[560px]">
      <EncabezadoSalud back="/salud/cuenta" eyebrow={useEyebrowProfesional()} title="Mis datos" />
      <Cargando q={q} lineas={[3]}>
        {({ usuario }) => (
          <DatosCuenta
            filas={[
              ['Nombre', usuario.nombre],
              ['Correo', usuario.email],
              ['Centro de salud', usuario.institucion ?? 'Sin centro registrado'],
              ['Especialidad', usuario.cargo ?? '—'],
            ]}
          />
        )}
      </Cargando>
    </div>
  )
}

export function AvisosSaludPage() {
  const q = useCuentaSalud()
  const guardar = useGuardarAvisosSalud()
  return (
    <div className="md:max-w-[560px]">
      <EncabezadoSalud back="/salud/cuenta" eyebrow={useEyebrowProfesional()} title="Notificaciones">
        Le avisamos por correo.
      </EncabezadoSalud>
      <Cargando q={q}>
        {({ notificaciones }) => (
          <FormAvisos
            opciones={[
              {
                id: 'revision',
                titulo: 'Revisión de mis indicaciones',
                detalle: 'Cuando la terapeuta revisa una indicación con posible conflicto y la publica a la familia.',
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
