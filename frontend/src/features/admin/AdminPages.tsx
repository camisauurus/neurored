import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ChevronRight, House, ListChecks, Lock, MessageCircle, ShieldCheck, Sparkles, User } from 'lucide-react'
import { type FilaDisciplina, type FilaEquipo, type Impacto, type Kpis, type PeriodoImpacto } from '@/api/client'
import { DISCIPLINAS } from '@/api/disciplinas'
import type { Disciplina } from '@/api/types'
import { CORREO_FUNDACION } from '@/app/contacto'
import { Aviso } from '@/components/ui/Aviso'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Chip } from '@/components/ui/Chip'
import { Dialog } from '@/components/ui/Dialog'
import { ErrorCarga } from '@/components/ui/ErrorCarga'
import { Avatar } from '@/components/ui/misc'
import { SkeletonCards } from '@/components/ui/Skeleton'
import { SelectField, TextField } from '@/components/ui/TextField'
import { Toast } from '@/components/ui/Toast'
import { useAvisoRuta } from '@/components/ui/useAvisoRuta'
import { useUsuario } from '@/features/auth/useAuth'
import { Cifra, Encabezado, Filtros, MensajeCentro, SegmentoBotones, TituloSeccion } from '@/features/comun/comunes'
import { Cargando, DatosCuenta, ListaCuenta } from '@/features/comun/CuentaComun'
import { cx } from '@/lib/cx'
import { fmtCuando, fmtHora } from '@/lib/fechas'
import {
  useCambiarDisciplina,
  useCambiarEstado,
  useCrearTerapeuta,
  useCuentaAdmin,
  useCuentaEquipo,
  useEquipo,
  useImpacto,
  useImpactoGrupo,
  useReporte,
} from './consultas'

// ---------- piezas comunes ----------

function EncabezadoAdmin(props: { eyebrow?: ReactNode; title: ReactNode; back?: string; children?: ReactNode }) {
  const { data } = useEquipo()
  const pendientes = data?.filas.some((f) => f.activo && f.dosPasos === 'pendiente') ?? false
  return <Encabezado rol="admin" campana={{ to: '/admin/equipo', etiqueta: 'Cuentas por activar', aviso: pendientes }} {...props} />
}

const PERIODOS: { id: PeriodoImpacto; label: string }[] = [
  { id: 'mes', label: 'Este mes' },
  { id: 'trimestre', label: '3 meses' },
  { id: 'anio', label: 'Año' },
]

function usePeriodo(): [PeriodoImpacto, (p: PeriodoImpacto) => void] {
  const [params, setParams] = useSearchParams()
  const p = params.get('periodo')
  const periodo: PeriodoImpacto = p === 'trimestre' || p === 'anio' ? p : 'mes'
  return [periodo, (x) => setParams(x === 'mes' ? {} : { periodo: x }, { replace: true })]
}

const conPeriodo = (ruta: string, p: PeriodoImpacto) => (p === 'mes' ? ruta : `${ruta}?periodo=${p}`)
const comprension = (n: number) => `${n > 0 ? '+' : ''}${n.toLocaleString('es-CL')}`
const mayuscula = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`

function AvisoAgregado() {
  return (
    <div className="flex gap-2.5 rounded-control bg-divider px-4 py-3 text-[14px] leading-[1.45]">
      <Lock className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
      <p>Solo datos agregados. Los grupos de menos de 5 casos se agrupan para no identificar a ninguna familia.</p>
    </div>
  )
}

function Cifras({ k }: { k: Kpis }) {
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Indicadores">
      <Cifra valor={k.familias} etiqueta="Familias activas" Icono={Sparkles} />
      <Cifra valor={`${k.tareasPct}%`} etiqueta="Tareas con resultado registrado" Icono={ListChecks} />
      <Cifra valor={comprension(k.comprension)} etiqueta="Comprensión del proceso (1 a 5)" Icono={MessageCircle} />
      <Cifra valor={`${k.gasPct}%`} etiqueta="Objetivos con avance (GAS)" Icono={House} />
    </ul>
  )
}

/** Gráfico de barras de F01: la barra del último mes en color, la meta como línea punteada. */
function Grafico({ serie, meta }: { serie: Impacto['serie']; meta: number }) {
  const max = 100
  return (
    <Card className="md:p-5">
      <TituloSeccion id="grafico">Tareas con resultado registrado</TituloSeccion>
      <figure aria-labelledby="grafico">
        <div className="relative mt-6 flex h-[180px] items-end gap-2 border-b border-line md:h-[200px] md:gap-6" aria-hidden>
          <div className="absolute inset-x-0 border-t-[1.5px] border-dashed border-pending" style={{ bottom: `${(meta / max) * 100}%` }}>
            <span className="absolute -top-5 left-0 text-[11px] font-bold text-pending">Meta {meta} %</span>
          </div>
          {serie.map((b, i) => (
            <div key={b.etiqueta + i} className="flex h-full flex-1 flex-col items-center justify-end">
              {b.pct === null ? (
                <span className="mb-1 text-[11px] text-muted">—</span>
              ) : (
                <>
                  <span className="mb-1 text-[11px] font-bold">{b.pct}%</span>
                  <span
                    className={cx('w-full max-w-[64px] rounded-t-[6px]', i === serie.length - 1 ? 'bg-primary' : 'bg-[#d3dbe5]')}
                    style={{ height: `${(b.pct / max) * 100}%` }}
                  />
                </>
              )}
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex gap-2 md:gap-6" aria-hidden>
          {serie.map((b, i) => (
            <span key={b.etiqueta + i} className="flex-1 text-center text-[11px] text-muted">
              {b.etiqueta}
            </span>
          ))}
        </div>
        <figcaption className="mt-2 text-[13px] text-muted">
          Meta de diseño: al menos {meta} %{serie.some((b) => b.pct === null) && ' · «—»: mes sin tareas esperadas'}
        </figcaption>
        <ul className="sr-only">
          {serie.map((b, i) => (
            <li key={b.etiqueta + i}>
              {b.etiqueta}: {b.pct === null ? 'sin datos' : `${b.pct} %`}
            </li>
          ))}
        </ul>
      </figure>
    </Card>
  )
}

function TablaDisciplinas({ filas, periodo }: { filas: FilaDisciplina[]; periodo: PeriodoImpacto }) {
  return (
    <section aria-labelledby="por-disciplina">
      <TituloSeccion id="por-disciplina">Por disciplina</TituloSeccion>
      <div className="rounded-card bg-white px-4 pb-1">
        <table className="w-full text-left text-[14px]">
          <thead>
            <tr className="border-b border-divider text-[11px] font-bold tracking-wide text-muted uppercase">
              <th scope="col" className="py-3.5 pr-2 font-bold">Disciplina</th>
              <th scope="col" className="py-3.5 pr-2 font-bold">Familias</th>
              <th scope="col" className="py-3.5 font-bold">Avance</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.id} className="border-b border-divider last:border-0">
                <td className="py-3 pr-2">
                  <Link to={conPeriodo(`/admin/impacto/${f.id}`, periodo)} className="hover:underline">
                    {f.nombre}
                  </Link>
                </td>
                <td className="py-3 pr-2">{f.familias}</td>
                <td className="py-3">{f.avancePct === null ? <span aria-label="Sin dato">—</span> : `${f.avancePct}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

// ---------- F01 ----------

/** F01 — Impacto (Figma 9:13684 / 11:21168). */
export function ImpactoPage() {
  const [periodo, setPeriodo] = usePeriodo()
  const { data, isPending, error, refetch } = useImpacto(periodo)
  return (
    <div className="md:max-w-[1040px]">
      <EncabezadoAdmin eyebrow={data ? `Fundación · ${data.mes}` : ' '} title="Impacto" />
      {isPending ? (
        <SkeletonCards lineas={[1, 2, 2, 4]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <SegmentoBotones etiqueta="Periodo" opciones={PERIODOS} valor={periodo} onCambiar={setPeriodo} className="w-full md:w-auto" />
            <span className="hidden md:contents">
              <ButtonLink to="/admin/reporte" variant="secondary" size="md">
                Descargar reporte mensual
              </ButtonLink>
            </span>
          </div>
          <AvisoAgregado />
          <Cifras k={data.kpis} />
          <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
            <Grafico serie={data.serie} meta={data.meta} />
            <TablaDisciplinas filas={data.disciplinas} periodo={periodo} />
          </div>
          <ButtonLink to="/admin/reporte" variant="secondary" block className="md:hidden">
            Descargar reporte mensual
          </ButtonLink>
        </div>
      )}
    </div>
  )
}

// ---------- F01 por disciplina / F02 ----------

/** Impacto de una disciplina; F02 si el grupo tiene menos de 5 casos (Figma 9:13827). */
export function ImpactoGrupoPage() {
  const id = useParams().disciplina ?? ''
  const [periodo, setPeriodo] = usePeriodo()
  const { data, isPending, error, refetch } = useImpactoGrupo(id, periodo)
  return (
    <div className="md:max-w-[1040px]">
      <EncabezadoAdmin back={conPeriodo('/admin', periodo)} eyebrow={data ? `${data.nombre} · ${data.mes}` : ' '} title="Impacto" />
      {isPending ? (
        <SkeletonCards lineas={[1, 2, 2]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : data.tipo === 'agrupada' ? (
        <div className="flex flex-col gap-4">
          <SegmentoBotones etiqueta="Periodo" opciones={PERIODOS} valor={periodo} onCambiar={setPeriodo} className="w-full md:w-auto md:self-start" />
          {id === 'otras' ? (
            // "Otras" ya es la suma de los grupos chicos: si aún no llega a 5, no hay a dónde derivar.
            <MensajeCentro
              icono={<Lock className="size-7" strokeWidth={1.8} />}
              titulo="Hay menos de 5 casos en este grupo"
              acciones={
                <ButtonLink to={conPeriodo('/admin', periodo)} variant="secondary" block>
                  Volver al impacto de la fundación
                </ButtonLink>
              }
            >
              Aun sumadas, las disciplinas con pocos casos no llegan a 5 en este periodo. Para proteger a las familias, sus cifras solo cuentan en el
              total de la fundación. Pruebe con un periodo más largo.
            </MensajeCentro>
          ) : (
            <MensajeCentro
              icono={<Lock className="size-7" strokeWidth={1.8} />}
              titulo="Hay menos de 5 casos en este grupo"
              acciones={
                <ButtonLink to={conPeriodo('/admin/impacto/otras', periodo)} variant="secondary" block>
                  Ver "Otras disciplinas"
                </ButtonLink>
              }
            >
              Para proteger a las familias, estos datos se muestran sumados en "Otras disciplinas".
            </MensajeCentro>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <SegmentoBotones etiqueta="Periodo" opciones={PERIODOS} valor={periodo} onCambiar={setPeriodo} className="w-full md:w-auto md:self-start" />
          <AvisoAgregado />
          <Cifras k={data.kpis} />
          {data.tipo === 'otras' && (
            <p className="text-[14px] leading-[1.5] text-muted">
              Suma de {new Intl.ListFormat('es', { type: 'conjunction' }).format(data.incluye.map((d) => d.nombre))}. Ninguna tiene 5 casos o más en el periodo, por eso no se muestran por
              separado.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

// ---------- F03 ----------

function descargar(nombre: string, contenido: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }))
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  a.click()
  URL.revokeObjectURL(url)
}

/** F03 — Reporte mensual (Figma 9:13783). PDF con el diálogo de impresión; planilla en CSV. */
export function ReportePage() {
  const { data, isPending, error, refetch } = useReporte()
  const filas: [string, string][] = data
    ? [
        ['Familias activas', String(data.kpis.familias)],
        ['Tareas registradas', `${data.kpis.tareasPct} %`],
        ['Comprensión', comprension(data.kpis.comprension)],
        ['Carga del cuidado', data.kpis.carga],
        ['Planes con escuela/salud', `${data.kpis.planesCoordinadosPct} %`],
      ]
    : []

  function planilla() {
    if (!data) return
    const csv = ['Indicador;Valor', ...filas.map(([k, v]) => `${k};${v}`)].join('\r\n')
    descargar(`neurored-reporte-${data.mes.replace(' ', '-')}.csv`, `﻿${csv}`, 'text/csv;charset=utf-8')
  }

  return (
    <div className="md:max-w-[560px]">
      <EncabezadoAdmin back="/admin" eyebrow={data ? mayuscula(data.mes) : ' '} title="Reporte mensual" />
      {isPending ? (
        <SkeletonCards lineas={[5]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <>
          <Card>
            <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-5 gap-y-1.5 text-[14px] sm:grid-cols-[auto_1fr]">
              {filas.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted">{k}</dt>
                  <dd className="font-bold">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <p className="mt-3 text-[13px] text-muted">Sin nombres ni registros clínicos individuales.</p>
          <div className="mt-5 flex flex-col gap-3 print:hidden">
            <Button onClick={() => window.print()}>Descargar PDF</Button>
            <Button variant="secondary" onClick={planilla}>
              Descargar planilla
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

// ---------- F04 ----------

const nombreDisciplina = (d?: Disciplina) => (d ? DISCIPLINAS[d].nombre : 'Sin disciplina')
const ninos = (n: number) => `${n} ${n === 1 ? 'niño' : 'niños'}`
const ChipEstado = ({ activo }: { activo: boolean }) => (activo ? <Chip tone="success">Activa</Chip> : <Chip tone="neutral">Inactiva</Chip>)
const ChipDosPasos = ({ f }: { f: FilaEquipo }) =>
  f.dosPasos === 'activa' ? <Chip tone="success">Activa</Chip> : <Chip tone="pending">Pendiente</Chip>

type FiltroEquipo = 'todos' | 'activos' | 'inactivos'

/** F04 — Equipo (Figma 9:13865 / 11:21422). */
export function EquipoPage() {
  const { data, isPending, error, refetch } = useEquipo()
  const [filtro, setFiltro] = useState<FiltroEquipo>('todos')
  const [params] = useSearchParams()
  const q = (params.get('q') ?? '').toLowerCase()
  const [aviso, cerrarAviso] = useAvisoRuta()
  const filas = data?.filas
    .filter((f) => filtro === 'todos' || (filtro === 'activos' ? f.activo : !f.activo))
    .filter((f) => !q || f.nombre.toLowerCase().includes(q) || f.email.includes(q))

  return (
    <div className="md:max-w-[1040px]">
      <EncabezadoAdmin
        eyebrow={data ? `${data.filas.length} terapeutas · ${data.disciplinas} disciplinas` : ' '}
        title="Equipo"
      />
      <div className="mb-4 flex flex-col gap-3 md:flex-row-reverse md:items-center md:justify-between">
        <ButtonLink to="/admin/equipo/nueva" block className="md:w-auto">
          Agregar terapeuta
        </ButtonLink>
        <Filtros
          etiqueta="Mostrar"
          opciones={[
            { id: 'todos', label: 'Todos' },
            { id: 'activos', label: 'Activos' },
            { id: 'inactivos', label: 'Inactivos' },
          ]}
          valor={filtro}
          onCambiar={setFiltro}
        />
      </div>
      {isPending ? (
        <SkeletonCards lineas={[2, 2, 2]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : !filas?.length ? (
        <MensajeCentro icono={<User className="size-7" strokeWidth={1.8} />} titulo="Sin resultados">
          {q ? `No hay cuentas con "${q}".` : 'No hay cuentas en este grupo.'}
        </MensajeCentro>
      ) : (
        <>
          <ul className="flex flex-col gap-3 md:hidden" aria-label="Terapeutas">
            {filas.map((f) => (
              <li key={f.id}>
                <Link to={`/admin/equipo/${f.id}`} className="flex items-center gap-3 rounded-card bg-white px-[14px] py-[14px] hover:bg-white/70">
                  <span className="self-start">
                    <Avatar initials={f.iniciales} size={40} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16px] leading-snug font-bold">{f.nombre}</span>
                    <span className="block text-[14px] leading-snug text-muted">
                      {nombreDisciplina(f.disciplina)} · {ninos(f.ninos)}
                    </span>
                    <span className="mt-1.5 flex flex-wrap gap-1.5">
                      <ChipEstado activo={f.activo} />
                      {f.activo && f.dosPasos === 'pendiente' && <Chip tone="pending">2 pasos pendiente</Chip>}
                    </span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden rounded-card bg-white px-4 pb-1 md:block">
            <table className="w-full text-left text-[14px]">
              <caption className="sr-only">Cuentas del equipo</caption>
              <thead>
                <tr className="border-b border-divider text-[11px] font-bold tracking-wide text-muted uppercase">
                  <th scope="col" className="py-4 pr-3 font-bold">Nombre</th>
                  <th scope="col" className="py-4 pr-3 font-bold">Disciplina</th>
                  <th scope="col" className="py-4 pr-3 font-bold">Niños vinculados</th>
                  <th scope="col" className="py-4 pr-3 font-bold">2 pasos</th>
                  <th scope="col" className="py-4 pr-3 font-bold">Estado</th>
                  <th scope="col" className="w-10 py-4">
                    <span className="sr-only">Abrir</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.id} className="border-b border-divider last:border-0">
                    <td className="py-3 pr-3">
                      <Link to={`/admin/equipo/${f.id}`} className="flex items-center gap-3 hover:underline">
                        <Avatar initials={f.iniciales} size={32} />
                        <span>
                          <span className="block font-bold">{f.nombre}</span>
                          <span className="block text-[12px] text-muted">{f.email}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="py-3 pr-3">{nombreDisciplina(f.disciplina)}</td>
                    <td className="py-3 pr-3">{f.ninos}</td>
                    <td className="py-3 pr-3">
                      <ChipDosPasos f={f} />
                    </td>
                    <td className="py-3 pr-3">
                      <ChipEstado activo={f.activo} />
                    </td>
                    <td className="py-3">
                      <Link
                        to={`/admin/equipo/${f.id}`}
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
      <Toast mensaje={aviso} onCerrar={cerrarAviso} />
    </div>
  )
}

// ---------- F05 ----------

const OPCIONES_DISCIPLINA = Object.entries(DISCIPLINAS) as [Disciplina, (typeof DISCIPLINAS)[Disciplina]][]

interface ErroresNueva {
  nombre?: string
  email?: string
  disciplina?: string
  general?: string
}

/** F05 — Agregar terapeuta (Figma 9:13941). */
export function AgregarTerapeutaPage() {
  const navigate = useNavigate()
  const crear = useCrearTerapeuta()
  const [errores, setErrores] = useState<ErroresNueva>({})

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const nombre = String(f.get('nombre') ?? '').trim()
    const email = String(f.get('email') ?? '').trim()
    const disciplina = String(f.get('disciplina') ?? '') as Disciplina | ''
    const errs: ErroresNueva = {}
    if (nombre.length < 3) errs.nombre = 'Escriba el nombre y apellido.'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errs.email = 'Escriba un correo válido, por ejemplo nombre@fundacion.cl.'
    if (!disciplina) errs.disciplina = 'Elija la disciplina.'
    setErrores(errs)
    if (Object.keys(errs).length || !disciplina) return
    try {
      await crear.mutateAsync({ nombre, email, disciplina })
      navigate('/admin/equipo', { state: { aviso: `Cuenta creada. Le enviamos un correo a ${email.toLowerCase()} para activarla.` } })
    } catch (err) {
      if (err instanceof Error && err.message === 'correo_en_uso') setErrores({ email: 'Ya existe una cuenta con ese correo.' })
      else setErrores({ general: 'No pudimos crear la cuenta. Revise su conexión e intente de nuevo.' })
    }
  }

  return (
    <div className="md:max-w-[560px]">
      <EncabezadoAdmin back="/admin/equipo" title="Agregar terapeuta" />
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-[18px]">
        <TextField label="Nombre" name="nombre" placeholder="Nombre y apellido" autoComplete="off" required error={errores.nombre} />
        <TextField label="Correo" name="email" type="email" placeholder="nombre@fundacion.cl" autoComplete="off" required error={errores.email} />
        <SelectField label="Disciplina" name="disciplina" defaultValue="" required error={errores.disciplina}>
          <option value="" disabled>
            Elegir disciplina
          </option>
          {OPCIONES_DISCIPLINA.map(([id, d]) => (
            <option key={id} value={id}>
              {d.nombre}
            </option>
          ))}
        </SelectField>
        <Aviso>Le llegará un correo para crear su contraseña y activar la verificación en 2 pasos.</Aviso>
        {errores.general && <Aviso tono="error">{errores.general}</Aviso>}
        <Button type="submit" block disabled={crear.isPending}>
          {crear.isPending ? 'Creando…' : 'Crear cuenta'}
        </Button>
      </form>
    </div>
  )
}

// ---------- F06 ----------

function ultimoIngreso(iso?: string) {
  if (!iso) return 'Aún no ingresa'
  const cuando = fmtCuando(iso, false)
  return cuando === 'hoy' || cuando === 'ayer' ? `${mayuscula(cuando)} ${fmtHora(iso)}` : cuando
}

/** F06 — Detalle de cuenta (Figma 9:14041 / 11:20957). */
export function CuentaEquipoPage() {
  const id = useParams().id ?? ''
  const { data, isPending, error, refetch } = useCuentaEquipo(id)
  const cambiarDisciplina = useCambiarDisciplina(id)
  const cambiarEstado = useCambiarEstado(id)
  const [dialogo, setDialogo] = useState<'disciplina' | 'desactivar' | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [errorAccion, setErrorAccion] = useState<string | null>(null)

  async function guardarDisciplina(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const d = String(new FormData(e.currentTarget).get('disciplina')) as Disciplina
    setErrorAccion(null)
    try {
      await cambiarDisciplina.mutateAsync(d)
      setDialogo(null)
      setAviso('Disciplina actualizada.')
    } catch {
      setErrorAccion('No pudimos guardar el cambio. Intente de nuevo.')
    }
  }

  async function estado(activo: boolean) {
    setErrorAccion(null)
    try {
      await cambiarEstado.mutateAsync(activo)
      setDialogo(null)
      setAviso(activo ? 'Cuenta reactivada.' : 'Cuenta desactivada. Ya no puede ingresar.')
    } catch {
      setErrorAccion('No pudimos cambiar el estado de la cuenta. Intente de nuevo.')
    }
  }

  const disciplina = data ? nombreDisciplina(data.disciplina) : ''
  return (
    <div className="md:max-w-[1040px]">
      <EncabezadoAdmin
        back="/admin/equipo"
        eyebrow={
          data ? (
            <>
              <span className="hidden md:inline">Equipo · </span>
              {disciplina}
            </>
          ) : (
            ' '
          )
        }
        title={data?.nombre ?? ' '}
      />
      {isPending ? (
        <SkeletonCards lineas={[5, 1, 1]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <div className="grid gap-4 md:grid-cols-[1.6fr_1fr] md:items-start">
          <div>
            <Card>
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-[14px]">
                {(
                  [
                    ['Correo', data.email],
                    ['Disciplina', disciplina],
                    ['Estado', data.activo ? 'Activa' : 'Inactiva'],
                    ['2 pasos', data.dosPasos === 'activa' ? 'Activa' : 'Pendiente'],
                    ['Último ingreso', ultimoIngreso(data.ultimoIngreso)],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted">{k}</dt>
                    <dd className="font-bold break-all">{v}</dd>
                  </div>
                ))}
              </dl>
            </Card>
            <p className="mt-3 text-[13px] text-muted">Administración no ve datos clínicos de los niños o niñas.</p>
          </div>
          <div className="flex flex-col gap-3">
            {errorAccion && !dialogo && <Aviso tono="error">{errorAccion}</Aviso>}
            <Button variant="secondary" onClick={() => setDialogo('disciplina')}>
              Editar disciplina
            </Button>
            {data.activo ? (
              <Button variant="dangerSoft" onClick={() => setDialogo('desactivar')}>
                Desactivar cuenta
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => void estado(true)} disabled={cambiarEstado.isPending}>
                Reactivar cuenta
              </Button>
            )}
          </div>

          <Dialog abierto={dialogo === 'disciplina'} onCerrar={() => setDialogo(null)} titulo="Editar disciplina">
            <form onSubmit={guardarDisciplina} className="mt-4 flex flex-col gap-4">
              <SelectField label="Disciplina" name="disciplina" defaultValue={data.disciplina}>
                {OPCIONES_DISCIPLINA.map(([d, x]) => (
                  <option key={d} value={d}>
                    {x.nombre}
                  </option>
                ))}
              </SelectField>
              {errorAccion && <Aviso tono="error">{errorAccion}</Aviso>}
              <Button type="submit" block disabled={cambiarDisciplina.isPending}>
                {cambiarDisciplina.isPending ? 'Guardando…' : 'Guardar'}
              </Button>
            </form>
          </Dialog>
          <Dialog abierto={dialogo === 'desactivar'} onCerrar={() => setDialogo(null)} titulo={`¿Desactivar la cuenta de ${data.nombre}?`} variante="centrado">
            <p className="mt-2 text-[15px] leading-[1.45] text-muted">
              No podrá ingresar a NeuroRed. Los planes y registros de los niños y niñas se conservan; puede reactivar la cuenta cuando quiera.
            </p>
            {errorAccion && <Aviso tono="error" className="mt-3">{errorAccion}</Aviso>}
            <div className="mt-5 flex flex-col gap-2.5">
              <Button variant="danger" onClick={() => void estado(false)} disabled={cambiarEstado.isPending}>
                {cambiarEstado.isPending ? 'Desactivando…' : 'Desactivar cuenta'}
              </Button>
              <Button variant="secondary" onClick={() => setDialogo(null)}>
                Cancelar
              </Button>
            </div>
          </Dialog>
        </div>
      )}
      <Toast mensaje={aviso} onCerrar={() => setAviso(null)} />
    </div>
  )
}

// ---------- F07 ----------

const EYEBROW_ADMIN = 'Administración de la fundación'

/** F07 — Mi cuenta (Figma 9:13987). */
export function CuentaAdminPage() {
  const usuario = useUsuario()
  return (
    <div className="md:max-w-[720px]">
      <EncabezadoAdmin eyebrow={EYEBROW_ADMIN} title="Mi cuenta" />
      <ListaCuenta
        opciones={[
          {
            to: '/admin/cuenta/seguridad',
            icono: <ShieldCheck className="size-5" strokeWidth={1.8} />,
            titulo: 'Verificación en 2 pasos',
            detalle: 'Obligatoria para su rol',
            chip: usuario.requiere2Pasos ? <Chip tone="success">Activa</Chip> : <Chip tone="neutral">Inactiva</Chip>,
          },
          { to: '/admin/cuenta/datos', icono: <User className="size-5" strokeWidth={1.8} />, titulo: 'Mis datos', detalle: 'Correo y teléfono' },
        ]}
      />
    </div>
  )
}

export function SeguridadAdminPage() {
  return (
    <div className="md:max-w-[560px]">
      <EncabezadoAdmin back="/admin/cuenta" eyebrow={EYEBROW_ADMIN} title="Verificación en 2 pasos" />
      <Aviso tono="exito" titulo="Activa">
        Cada vez que ingresa, además de su contraseña le pedimos un código de 6 dígitos. Es obligatoria porque administra las cuentas del
        equipo.
      </Aviso>
      <Card className="mt-4 text-[15px] leading-[1.5]">
        <p className="font-bold">Si pierde su teléfono</p>
        <p className="mt-1">
          Ingrese con uno de sus códigos de respaldo y escriba a soporte para registrar un teléfono nuevo:{' '}
          <a href={`mailto:${CORREO_FUNDACION}`} className="font-bold text-primary-strong underline underline-offset-2">
            {CORREO_FUNDACION}
          </a>
          .
        </p>
      </Card>
    </div>
  )
}

export function DatosAdminPage() {
  const q = useCuentaAdmin()
  return (
    <div className="md:max-w-[560px]">
      <EncabezadoAdmin back="/admin/cuenta" eyebrow={EYEBROW_ADMIN} title="Mis datos" />
      <Cargando q={q} lineas={[3]}>
        {({ usuario }) => (
          <DatosCuenta
            pieAdmin={false}
            filas={[
              ['Nombre', usuario.nombre],
              ['Correo', usuario.email],
              ['Teléfono', usuario.telefono ?? 'Sin teléfono registrado'],
            ]}
          />
        )}
      </Cargando>
    </div>
  )
}
