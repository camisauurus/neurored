import { ApiError } from '../errors'
import type { Nino, OrientacionAula, Participacion, Usuario } from '../types'
import { ahoraISO } from '@/lib/fechas'
import { accesoExterno, exigirRol, preferencias, registrarEvento, terapeutasDe, usuarioPorId } from './comun'
import { exigirConexion } from './sesion'
import { escribir, latencia, leer, type MockDb } from './store'

/**
 * Servicios del docente (D01–D08). Solo ve estudiantes con vínculo y autorización
 * vigente del representante legal, y de ellos solo la orientación para el aula
 * aprobada por la terapeuta: nunca diagnósticos, medicación ni registros clínicos.
 * Sus observaciones llegan al plan del niño o niña y a la terapeuta responsable.
 */

export const MAX_OBSERVACION_AULA = 500
export const MAX_COMENTARIO_EQUIPO = 300
export const APOYOS_AULA = ['Pausa activa', 'Anticipación visual', 'Lugar cerca del docente', 'Tiempo extra'] as const
export const PARTICIPACIONES: { id: Participacion; label: string }[] = [
  { id: 'baja', label: 'Baja' },
  { id: 'media', label: 'Media' },
  { id: 'alta', label: 'Alta' },
]

const NOTIF_DOCENTE = { orientaciones: true }

export type EstudianteResumen = Pick<Nino, 'id' | 'inicial' | 'codigo' | 'curso'>

export interface FilaEstudiante {
  nino: EstudianteResumen
  acceso: boolean
  /** Sin acceso: fecha en que venció o se revocó la autorización. */
  sinAccesoDesde?: string
  motivo?: 'vencido' | 'revocado'
  orientacion?: { id: string; titulo: string }
  /** La orientación vigente es nueva para el docente. */
  nueva: boolean
}

export interface OrientacionDocente {
  id: string
  titulo: string
  descripcion: string
  queObservar: string
  duracionMin?: number
  aprobadaPor: string
  aprobadaEn?: string
}

export type DetalleEstudiante =
  | { acceso: true; nino: EstudianteResumen; orientacion: OrientacionDocente | null; autorizadoHasta?: string }
  | { acceso: false; nino: EstudianteResumen; motivo: 'vencido' | 'revocado'; desde: string }

export interface ObservacionDocente {
  id: string
  ninoId: string
  inicial: string
  fecha: string
  titulo: string
  detalle: string
}

export interface DatosObservacion {
  participacion: Participacion
  apoyos: string[]
  comoSeRegulo: string
  comentario?: string
}

function contexto() {
  return { yo: exigirRol('docente') }
}

const resumen = (n: Nino): EstudianteResumen => ({ id: n.id, inicial: n.inicial, codigo: n.codigo, curso: n.curso })

/** Orientación aprobada más reciente para este docente. */
function vigente(db: MockDb, ninoId: string, docenteId: string): OrientacionAula | undefined {
  return db.orientaciones
    .filter((o) => o.ninoId === ninoId && o.docenteId === docenteId && o.estado === 'aprobada')
    .sort((a, b) => (b.aprobadaEn ?? b.creadaEn).localeCompare(a.aprobadaEn ?? a.creadaEn))[0]
}

/** Estudiante vinculado (con o sin acceso vigente). Sin vínculo ni autorización: "sin permiso". */
function vinculado(yo: Usuario, ninoId: string, db: MockDb = leer()) {
  const nino = db.ninos.find((n) => n.id === ninoId)
  const acceso = nino ? accesoExterno(yo.id, nino.id, 'escuela', db) : null
  if (!nino || !acceso) throw new ApiError('sin_permiso')
  return { nino, acceso }
}

/** D01 — Mis estudiantes. */
export async function estudiantes(): Promise<{ docente: Usuario; filas: FilaEstudiante[] }> {
  const { yo } = contexto()
  const db = leer()
  const filas = db.vinculos
    .filter((v) => v.usuarioId === yo.id && v.vigente)
    .flatMap((v): FilaEstudiante[] => {
      const nino = db.ninos.find((n) => n.id === v.ninoId)
      const acceso = nino && accesoExterno(yo.id, nino.id, 'escuela', db)
      if (!nino || !acceso) return []
      if (!acceso.acceso) return [{ nino: resumen(nino), acceso: false, sinAccesoDesde: acceso.fecha, motivo: acceso.motivo, nueva: false }]
      const o = vigente(db, nino.id, yo.id)
      return [{ nino: resumen(nino), acceso: true, orientacion: o && { id: o.id, titulo: o.titulo }, nueva: !!o && !o.vistaPorDocente }]
    })
    .sort((a, b) => Number(b.acceso) - Number(a.acceso) || Number(b.nueva) - Number(a.nueva) || a.nino.inicial.localeCompare(b.nino.inicial))
  return latencia({ docente: yo, filas })
}

/** D02 / D06 — Orientación para el aula, o aviso de autorización vencida. Abrirla la marca como vista. */
export async function estudiante(ninoId: string): Promise<DetalleEstudiante> {
  const { yo } = contexto()
  const { nino, acceso } = vinculado(yo, ninoId)
  if (!acceso.acceso) return latencia({ acceso: false, nino: resumen(nino), motivo: acceso.motivo, desde: acceso.fecha })
  const o = vigente(leer(), nino.id, yo.id)
  if (o && !o.vistaPorDocente)
    escribir((db) => {
      db.orientaciones.find((x) => x.id === o.id)!.vistaPorDocente = true
    })
  return latencia({
    acceso: true,
    nino: resumen(nino),
    autorizadoHasta: acceso.hasta,
    orientacion: o
      ? {
          id: o.id,
          titulo: o.titulo,
          descripcion: o.descripcion,
          queObservar: o.queObservar,
          duracionMin: o.duracionMin,
          aprobadaPor: o.aprobadaPor ? (usuarioPorId(o.aprobadaPor)?.nombreCorto ?? 'la terapeuta') : 'la terapeuta',
          aprobadaEn: o.aprobadaEn,
        }
      : null,
  })
}

/** D03 → D04 — Registra la observación del día; llega al plan y a la terapeuta responsable (C01, C05). */
export async function registrarObservacion(ninoId: string, datos: DatosObservacion): Promise<{ id: string; terapeuta: string | null }> {
  const { yo } = contexto()
  const { nino, acceso } = vinculado(yo, ninoId)
  if (!acceso.acceso) throw new ApiError('sin_permiso')
  const texto = datos.comoSeRegulo.trim()
  const comentario = datos.comentario?.trim() || undefined
  const apoyos = datos.apoyos.filter((a) => (APOYOS_AULA as readonly string[]).includes(a))
  if (!texto || texto.length > MAX_OBSERVACION_AULA || (comentario && comentario.length > MAX_COMENTARIO_EQUIPO))
    throw new ApiError('desconocido', 'Observación no válida')
  if (!PARTICIPACIONES.some((p) => p.id === datos.participacion)) throw new ApiError('desconocido', 'Participación no válida')
  exigirConexion()

  const db0 = leer()
  const o = vigente(db0, nino.id, yo.id)
  const responsable = (o?.aprobadaPor && usuarioPorId(o.aprobadaPor, db0)) || terapeutasDe(nino.id, db0)[0]
  const id = `obs-${Date.now()}`
  escribir((db) => {
    db.registrosEquipo.push({
      id,
      ninoId: nino.id,
      tipo: 'observacion_escolar',
      autorId: yo.id,
      fecha: ahoraISO(),
      titulo: `Participación ${datos.participacion}`,
      detalle: texto,
      participacion: datos.participacion,
      apoyos,
      comentario,
      orientacionId: o?.id,
      vistoPorTerapeuta: false,
    })
    registrarEvento(db, nino.id, yo.nombreCorto, 'Registró una observación del aula', `Participación ${datos.participacion}.`)
  })
  await latencia(null, 500)
  return { id, terapeuta: responsable ? responsable.nombreCorto : null }
}

/** D05 — Observaciones que este docente envió al equipo. */
export async function observaciones(): Promise<ObservacionDocente[]> {
  const { yo } = contexto()
  const db = leer()
  const inicial = (id: string) => db.ninos.find((n) => n.id === id)?.inicial ?? ''
  return latencia(
    db.registrosEquipo
      .filter((r) => r.tipo === 'observacion_escolar' && r.autorId === yo.id)
      .sort((a, b) => b.fecha.localeCompare(a.fecha))
      .map((r) => ({ id: r.id, ninoId: r.ninoId, inicial: inicial(r.ninoId), fecha: r.fecha, titulo: r.titulo, detalle: r.detalle })),
  )
}

/** D08 — Mi cuenta. */
export async function cuenta(): Promise<{ usuario: Usuario; notificaciones: { orientaciones: boolean } }> {
  const { yo } = contexto()
  const n = preferencias(leer(), yo.id, NOTIF_DOCENTE)
  return latencia({ usuario: yo, notificaciones: { orientaciones: n.orientaciones } })
}

export async function guardarNotificaciones(n: { orientaciones: boolean }): Promise<void> {
  const { yo } = contexto()
  exigirConexion()
  escribir((db) => {
    db.preferencias[yo.id] = { orientaciones: !!n.orientaciones }
  })
  await latencia(null, 300)
}
