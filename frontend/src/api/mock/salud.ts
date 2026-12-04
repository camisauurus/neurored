import { DISCIPLINAS } from '../disciplinas'
import { ApiError } from '../errors'
import type { Estrategia, Nino, ResultadoTarea, TipoIndicacion, Usuario } from '../types'
import { ahoraISO, diasEntre, hoyISO } from '@/lib/fechas'
import { exigirRol, idsConAcceso, preferencias, registrarEvento, terapeutasDe } from './comun'
import { exigirConexion } from './sesion'
import { escribir, latencia, leer, type MockDb } from './store'

/**
 * Servicios de la profesional de salud (E01–E07). Ve la evolución integral de sus
 * pacientes autorizados (resúmenes, no los textos de la familia) y registra
 * indicaciones. El Orquestador revisa si una indicación choca con una estrategia
 * activa: si es así, avisa a la terapeuta y la familia no la ve hasta su revisión (C18).
 */

export const MAX_INDICACION = 500
export const TIPOS_INDICACION: { id: TipoIndicacion; label: string }[] = [
  { id: 'medicacion', label: 'Medicación' },
  { id: 'control', label: 'Control' },
  { id: 'recomendacion', label: 'Recomendación' },
]

export type PeriodoEvolucion = '30' | '90' | 'todo'

const NOTIF_SALUD = { revision: true }
const RESULTADO: Record<ResultadoTarea, string> = { funciono: 'Funcionó', no_funciono: 'No funcionó', no_pude: 'No pude hacerla' }

export interface FilaPaciente {
  nino: Pick<Nino, 'id' | 'inicial' | 'edad' | 'codigo'>
  proximoControl?: string
  disciplinas: number
  /** Hay registros del equipo, la escuela o el hogar de los últimos 3 días. */
  novedades: boolean
}

export interface HitoEvolucion {
  id: string
  fecha: string
  fuente: 'terapia' | 'hogar' | 'escuela'
  /** "TO", "Fono" (solo terapia). */
  etiqueta?: string
  /** "Terapia ocupacional" (solo terapia). */
  area?: string
  titulo: string
}

export interface Evolucion {
  nino: Pick<Nino, 'id' | 'inicial' | 'edad'>
  objetivo: { titulo: string; diasLogrados: number; metaDias: number; gas?: number } | null
  stats: { sesiones: number; tareasPositivasPct: number | null; observaciones: number; indicacionesVigentes: number }
  terapia: HitoEvolucion[]
  hogar: HitoEvolucion[]
  escuela: HitoEvolucion[]
  /** Los tres más recientes de todas las fuentes (vista de celular, E02). */
  reciente: HitoEvolucion[]
}

export interface DatosIndicacion {
  tipo: TipoIndicacion
  detalle: string
  vigenteDesde: string
  proximoControl?: string
}

export interface ResultadoIndicacion {
  id: string
  fecha: string
  /** El Orquestador encontró una estrategia que podría chocar. */
  conflicto: { estrategia: string; terapeuta: string } | null
}

export interface FilaIndicacion {
  id: string
  ninoId: string
  inicial: string
  tipo: TipoIndicacion
  titulo: string
  vigenteDesde?: string
  proximoControl?: string
  /** "en_revision": hay una alerta de conflicto abierta para la terapeuta. */
  estado: 'en_revision' | 'vigente'
}

function contexto() {
  return { yo: exigirRol('salud') }
}

function pacientePermitido(yo: Usuario, ninoId: string, db: MockDb = leer()): Nino {
  const nino = db.ninos.find((n) => n.id === ninoId)
  if (!nino || !idsConAcceso(yo.id, 'salud', db).includes(ninoId)) throw new ApiError('sin_permiso')
  return nino
}

function proximoControl(db: MockDb, ninoId: string): string | undefined {
  return db.registrosEquipo
    .filter((r) => r.ninoId === ninoId && r.tipo === 'indicacion_salud' && r.proximoControl && r.proximoControl >= hoyISO())
    .map((r) => r.proximoControl!)
    .sort()[0]
}

function enRevision(db: MockDb, registroId: string): boolean {
  return db.alertas.some((a) => !a.revisada && a.conflicto?.registroId === registroId)
}

/** E01 — Mis pacientes. */
export async function pacientes(): Promise<{ profesional: Usuario; filas: FilaPaciente[] }> {
  const { yo } = contexto()
  const db = leer()
  const hoy = hoyISO()
  const filas = idsConAcceso(yo.id, 'salud', db)
    .map((id) => db.ninos.find((n) => n.id === id)!)
    .map((n) => ({
      nino: { id: n.id, inicial: n.inicial, edad: n.edad, codigo: n.codigo },
      proximoControl: proximoControl(db, n.id),
      disciplinas: n.equipo.length,
      novedades:
        db.registrosEquipo.some((r) => r.ninoId === n.id && r.autorId !== yo.id && diasEntre(r.fecha, hoy) <= 3) ||
        db.registros.some((r) => r.ninoId === n.id && diasEntre(r.fecha, hoy) <= 3),
    }))
    .sort((a, b) => Number(b.novedades) - Number(a.novedades) || a.nino.inicial.localeCompare(b.nino.inicial))
  return latencia({ profesional: yo, filas })
}

/** E02 — Evolución integral: terapia, hogar y escuela en el periodo, sin textos de la familia. */
export async function evolucion(ninoId: string, periodo: PeriodoEvolucion = '30'): Promise<Evolucion> {
  const { yo } = contexto()
  const db = leer()
  const nino = pacientePermitido(yo, ninoId, db)
  const hoy = hoyISO()
  const enPeriodo = (fecha: string) => periodo === 'todo' || diasEntre(fecha, hoy) < Number(periodo)

  const equipo = db.registrosEquipo.filter((r) => r.ninoId === nino.id && enPeriodo(r.fecha))
  const sesiones = equipo.filter((r) => r.tipo === 'sesion').sort((a, b) => b.fecha.localeCompare(a.fecha))
  const aula = equipo.filter((r) => r.tipo === 'observacion_escolar').sort((a, b) => b.fecha.localeCompare(a.fecha))
  const hogar = db.registros.filter((r) => r.ninoId === nino.id && enPeriodo(r.fecha)).sort((a, b) => b.fecha.localeCompare(a.fecha))
  const tarea = (id: string) => db.tareas.find((t) => t.id === id)?.titulo.toLowerCase() ?? 'tarea del hogar'

  const terapia: HitoEvolucion[] = sesiones.map((r) => ({
    id: r.id,
    fecha: r.fecha,
    fuente: 'terapia',
    etiqueta: r.disciplina ? DISCIPLINAS[r.disciplina].corta : undefined,
    area: r.disciplina ? DISCIPLINAS[r.disciplina].nombre : undefined,
    titulo: r.titulo,
  }))
  const casa: HitoEvolucion[] = hogar.map((r) => ({
    id: r.id,
    fecha: r.creadoEn,
    fuente: 'hogar',
    titulo: r.resultado === 'funciono' ? `${RESULTADO[r.resultado]}: ${tarea(r.tareaId)}` : RESULTADO[r.resultado],
  }))
  const escuela: HitoEvolucion[] = aula.map((r) => ({ id: r.id, fecha: r.fecha, fuente: 'escuela', titulo: r.titulo }))
  const objetivo = db.objetivos.find((o) => o.ninoId === nino.id)

  return latencia({
    nino: { id: nino.id, inicial: nino.inicial, edad: nino.edad },
    objetivo: objetivo
      ? { titulo: objetivo.titulo, diasLogrados: objetivo.diasLogrados, metaDias: objetivo.metaDias, gas: objetivo.gas }
      : null,
    stats: {
      sesiones: sesiones.length,
      tareasPositivasPct: hogar.length ? Math.round((hogar.filter((r) => r.resultado === 'funciono').length / hogar.length) * 100) : null,
      observaciones: aula.length,
      indicacionesVigentes: db.registrosEquipo.filter(
        (r) =>
          r.ninoId === nino.id &&
          r.tipo === 'indicacion_salud' &&
          !enRevision(db, r.id) &&
          (!r.vigenteDesde || r.vigenteDesde <= hoy) &&
          (!r.proximoControl || r.proximoControl >= hoy),
      ).length,
    },
    terapia: terapia.slice(0, 3),
    hogar: casa.slice(0, 3),
    escuela: escuela.slice(0, 3),
    reciente: [...terapia, ...casa, ...escuela].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 3),
  })
}

/** Título corto de la indicación: la primera frase del detalle ("Cambio de horario del tratamiento…"). */
function tituloDe(detalle: string): string {
  const frase = detalle.split(/[.;:,(]/)[0].trim()
  return frase.length > 48 ? `${frase.slice(0, 45).trimEnd()}…` : frase
}

/**
 * Orquestador (simulado): una medicación, o una recomendación que toca horarios o el
 * sueño, puede chocar con una estrategia activa del plan.
 */
function detectarConflicto(db: MockDb, ninoId: string, d: DatosIndicacion): Estrategia | undefined {
  if (d.tipo === 'control') return undefined
  const toca = d.tipo === 'medicacion' || /horario|mañana|tarde|sueñ|dorm|somnol|cansan/i.test(d.detalle)
  if (!toca) return undefined
  const activas = db.estrategias.filter((e) => e.ninoId === ninoId && e.activa)
  return activas.find((e) => e.disciplina === 'terapia_ocupacional') ?? activas[0]
}

/** E03 → E04 — Registra una indicación. Si el Orquestador ve un posible conflicto, avisa a la terapeuta (C17–C18). */
export async function registrarIndicacion(ninoId: string, d: DatosIndicacion): Promise<ResultadoIndicacion> {
  const { yo } = contexto()
  const nino = pacientePermitido(yo, ninoId)
  const detalle = d.detalle.trim()
  if (!TIPOS_INDICACION.some((t) => t.id === d.tipo)) throw new ApiError('desconocido', 'Tipo no válido')
  if (!detalle || detalle.length > MAX_INDICACION || !d.vigenteDesde) throw new ApiError('desconocido', 'Indicación incompleta')
  if (d.tipo === 'control' && !d.proximoControl) throw new ApiError('desconocido', 'Falta la fecha del control')
  if (d.proximoControl && d.proximoControl < d.vigenteDesde) throw new ApiError('desconocido', 'El control es antes de la vigencia')
  exigirConexion()

  const db0 = leer()
  const estrategia = detectarConflicto(db0, nino.id, d)
  const terapeutas = terapeutasDe(nino.id, db0)
  const responsable = estrategia && (terapeutas.find((t) => t.disciplina === estrategia.disciplina) ?? terapeutas[0])
  const id = `sal-${Date.now()}`
  const fecha = ahoraISO()
  const titulo = d.tipo === 'control' ? 'Próximo control' : tituloDe(detalle)

  escribir((db) => {
    db.registrosEquipo.push({
      id,
      ninoId: nino.id,
      tipo: 'indicacion_salud',
      autorId: yo.id,
      fecha,
      titulo,
      detalle,
      tipoIndicacion: d.tipo,
      vigenteDesde: d.vigenteDesde,
      proximoControl: d.proximoControl || undefined,
      // Con posible conflicto, la familia la ve solo después de la revisión de la terapeuta.
      visibleFamilia: !estrategia,
      vistoPorTerapeuta: false,
    })
    if (estrategia) {
      const corta = DISCIPLINAS[estrategia.disciplina].corta
      db.alertas.push({
        id: `a-${Date.now()}`,
        ninoId: nino.id,
        origen: 'conflicto',
        titulo: 'Indicación de salud vs. estrategia activa',
        detalle: `${yo.nombreCorto} registró ${d.tipo === 'medicacion' ? 'un cambio de tratamiento' : 'una recomendación'}`,
        urgente: d.tipo === 'medicacion',
        creadaEn: fecha,
        revisada: false,
        conflicto: {
          registroId: id,
          fuente: `Indicación de salud · ${yo.nombreCorto}`,
          indicacion: detalle,
          estrategiaId: estrategia.id,
          estrategia: `${estrategia.titulo} (${corta}).`,
          sugerencia: 'Revisar si conviene mover la estrategia a otro momento del día mientras se ajusta la indicación.',
          contactoId: yo.id,
        },
      })
    }
    registrarEvento(db, nino.id, yo.nombreCorto, 'Registró una indicación de salud', estrategia ? 'Con posible conflicto: en revisión.' : undefined)
  })
  await latencia(null, 600)
  return {
    id,
    fecha,
    conflicto: estrategia ? { estrategia: estrategia.titulo, terapeuta: responsable?.nombreCorto ?? 'la terapeuta responsable' } : null,
  }
}

/** E05 — Mis indicaciones. */
export async function indicaciones(): Promise<FilaIndicacion[]> {
  const { yo } = contexto()
  const db = leer()
  const permitidos = idsConAcceso(yo.id, 'salud', db)
  const inicial = (id: string) => db.ninos.find((n) => n.id === id)?.inicial ?? ''
  return latencia(
    db.registrosEquipo
      .filter((r) => r.tipo === 'indicacion_salud' && r.autorId === yo.id && permitidos.includes(r.ninoId))
      .sort((a, b) => b.fecha.localeCompare(a.fecha))
      .map((r) => ({
        id: r.id,
        ninoId: r.ninoId,
        inicial: inicial(r.ninoId),
        tipo: r.tipoIndicacion ?? 'recomendacion',
        titulo: r.titulo,
        vigenteDesde: r.vigenteDesde,
        proximoControl: r.proximoControl,
        estado: enRevision(db, r.id) ? 'en_revision' : 'vigente',
      })),
  )
}

/** E07 — Mi cuenta. */
export async function cuenta(): Promise<{ usuario: Usuario; notificaciones: { revision: boolean } }> {
  const { yo } = contexto()
  const n = preferencias(leer(), yo.id, NOTIF_SALUD)
  return latencia({ usuario: yo, notificaciones: { revision: n.revision } })
}

export async function guardarNotificaciones(n: { revision: boolean }): Promise<void> {
  const { yo } = contexto()
  exigirConexion()
  escribir((db) => {
    db.preferencias[yo.id] = { revision: !!n.revision }
  })
  await latencia(null, 300)
}
