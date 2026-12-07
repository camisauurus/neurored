import { DISCIPLINAS } from '../disciplinas'
import { ApiError } from '../errors'
import type { Disciplina, Usuario } from '../types'
import { aFecha, hoyISO } from '@/lib/fechas'
import { exigirRol } from './comun'
import { META_TAREAS_PCT, MINIMO_GRUPO, impactoFicticio, type Kpis, type PeriodoImpacto } from './fixturesAdmin'
import { exigirConexion } from './sesion'
import { escribir, latencia, leer } from './store'

/**
 * Servicios de administración de la fundación (F01–F07). Solo datos agregados del
 * impacto y la gestión de las cuentas del equipo: administración no ve datos
 * clínicos ni registros individuales de los niños o niñas.
 */

export type { Kpis, PeriodoImpacto }
export { META_TAREAS_PCT, MINIMO_GRUPO }

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

export interface FilaDisciplina {
  id: Disciplina | 'otras'
  nombre: string
  familias: number
  /** Objetivos con avance (GAS). Los grupos sumados no lo muestran. */
  avancePct: number | null
}

export interface Impacto {
  /** Último mes cerrado: "noviembre 2026". */
  mes: string
  kpis: Kpis
  /** Por mes; `null` si ese mes no había tareas esperadas (no es un 0 %). */
  serie: { etiqueta: string; pct: number | null }[]
  meta: number
  disciplinas: FilaDisciplina[]
}

export type ImpactoGrupo =
  | { tipo: 'disciplina'; nombre: string; mes: string; kpis: Kpis }
  | { tipo: 'otras'; nombre: string; mes: string; kpis: Kpis; incluye: { id: Disciplina; nombre: string }[] }
  /** Menos de 5 casos: no se muestran sus cifras (F02). */
  | { tipo: 'agrupada'; nombre: string; mes: string }

export interface FilaEquipo {
  id: string
  nombre: string
  iniciales: string
  email: string
  disciplina?: Disciplina
  ninos: number
  dosPasos: 'activa' | 'pendiente'
  activo: boolean
}

export interface DetalleCuenta extends FilaEquipo {
  ultimoIngreso?: string
}

function contexto() {
  return { yo: exigirRol('admin') }
}

/** Último mes cerrado (el reporte de diciembre se lee en enero). */
function mesCerrado(): { mes: number; anio: number } {
  const d = aFecha(hoyISO())
  d.setDate(1)
  d.setMonth(d.getMonth() - 1)
  return { mes: d.getMonth(), anio: d.getFullYear() }
}

function nombreMes(): string {
  const { mes, anio } = mesCerrado()
  return `${MESES[mes]} ${anio}`
}

function etiquetas(n: number): string[] {
  const { mes } = mesCerrado()
  return Array.from({ length: n }, (_, i) => {
    const m = MESES[(mes - (n - 1 - i) + 120) % 12]
    return n > 6 ? m[0].toUpperCase() : `${m[0].toUpperCase()}${m.slice(1, 3)}`
  })
}

function sumar(grupos: { familias: number; kpis: Kpis }[]): Kpis {
  const total = grupos.reduce((s, g) => s + g.familias, 0) || 1
  const prom = (f: (k: Kpis) => number) => grupos.reduce((s, g) => s + f(g.kpis) * g.familias, 0) / total
  return {
    familias: grupos.reduce((s, g) => s + g.familias, 0),
    tareasPct: Math.round(prom((k) => k.tareasPct)),
    comprension: Math.round(prom((k) => k.comprension) * 10) / 10,
    gasPct: Math.round(prom((k) => k.gasPct)),
    carga: 'Sin aumento',
    planesCoordinadosPct: Math.round(prom((k) => k.planesCoordinadosPct)),
  }
}

function grupos(periodo: PeriodoImpacto) {
  const datos = impactoFicticio[periodo]
  const todas = (Object.keys(datos.porDisciplina) as Disciplina[]).map((id) => ({ id, ...datos.porDisciplina[id] }))
  return {
    grandes: todas.filter((g) => g.familias >= MINIMO_GRUPO).sort((a, b) => b.familias - a.familias),
    chicas: todas.filter((g) => g.familias < MINIMO_GRUPO),
  }
}

/** F01 — Impacto de la fundación en el periodo. */
export async function impacto(periodo: PeriodoImpacto = 'mes'): Promise<Impacto> {
  contexto()
  const datos = impactoFicticio[periodo]
  const { grandes, chicas } = grupos(periodo)
  const disciplinas: FilaDisciplina[] = grandes.map((g) => ({
    id: g.id,
    nombre: DISCIPLINAS[g.id].nombre,
    familias: g.familias,
    avancePct: g.kpis.gasPct,
  }))
  if (chicas.length)
    disciplinas.push({ id: 'otras', nombre: 'Otras (grupos < 5)', familias: chicas.reduce((s, g) => s + g.familias, 0), avancePct: null })
  const et = etiquetas(datos.serie.length)
  return latencia({
    mes: nombreMes(),
    kpis: datos.kpis,
    serie: datos.serie.map((pct, i) => ({ etiqueta: et[i], pct })),
    meta: META_TAREAS_PCT,
    disciplinas,
  })
}

/** F01 por disciplina, o F02 si el grupo tiene menos de 5 casos. */
export async function impactoDisciplina(id: string, periodo: PeriodoImpacto = 'mes'): Promise<ImpactoGrupo> {
  contexto()
  const { grandes, chicas } = grupos(periodo)
  const mes = nombreMes()
  if (id === 'otras') {
    if (!chicas.length) throw new ApiError('no_encontrado')
    return latencia({
      tipo: 'otras',
      nombre: 'Otras disciplinas',
      mes,
      kpis: sumar(chicas),
      incluye: chicas.map((g) => ({ id: g.id, nombre: DISCIPLINAS[g.id].nombre })),
    })
  }
  const grande = grandes.find((g) => g.id === id)
  if (grande) return latencia({ tipo: 'disciplina', nombre: DISCIPLINAS[grande.id].nombre, mes, kpis: grande.kpis })
  const chica = chicas.find((g) => g.id === id)
  if (chica) return latencia({ tipo: 'agrupada', nombre: DISCIPLINAS[chica.id].nombre, mes })
  throw new ApiError('no_encontrado')
}

/** F03 — Reporte mensual (último mes cerrado). */
export async function reporte(): Promise<{ mes: string; kpis: Kpis }> {
  contexto()
  return latencia({ mes: nombreMes(), kpis: impactoFicticio.mes.kpis })
}

function aFila(u: Usuario): DetalleCuenta {
  return {
    id: u.id,
    nombre: u.nombre,
    iniciales: u.iniciales,
    email: u.email,
    disciplina: u.disciplina,
    ninos: u.ninosACargo ?? 0,
    dosPasos: u.dosPasosActiva === false ? 'pendiente' : 'activa',
    activo: u.activo !== false,
    ultimoIngreso: u.ultimoIngreso,
  }
}

function terapeuta(id: string): Usuario {
  const u = leer().usuarios.find((x) => x.id === id && x.rol === 'terapeuta')
  if (!u) throw new ApiError('no_encontrado')
  return u
}

/** F04 — Equipo de terapeutas. */
export async function equipo(): Promise<{ filas: FilaEquipo[]; disciplinas: number }> {
  contexto()
  const ts = leer().usuarios.filter((u) => u.rol === 'terapeuta')
  return latencia({
    filas: ts.map(aFila).sort((a, b) => Number(b.activo) - Number(a.activo) || b.ninos - a.ninos),
    disciplinas: new Set(ts.map((t) => t.disciplina).filter(Boolean)).size,
  })
}

/** F06 — Detalle de una cuenta del equipo. */
export async function cuentaEquipo(id: string): Promise<DetalleCuenta> {
  contexto()
  return latencia(aFila(terapeuta(id)))
}

export interface DatosTerapeuta {
  nombre: string
  email: string
  disciplina: Disciplina
}

function iniciales(nombre: string): string {
  return nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('')
}

/** F05 — Crea la cuenta; en el backend real se envía el correo para crear la contraseña y la verificación en 2 pasos. */
export async function crearTerapeuta(d: DatosTerapeuta): Promise<{ id: string }> {
  contexto()
  const nombre = d.nombre.trim().replace(/\s+/g, ' ')
  const email = d.email.trim().toLowerCase()
  if (!nombre || !email || !(d.disciplina in DISCIPLINAS)) throw new ApiError('desconocido', 'Datos incompletos')
  if (leer().usuarios.some((u) => u.email === email)) throw new ApiError('desconocido', 'correo_en_uso')
  exigirConexion()
  const id = `u-terapeuta-${Date.now()}`
  escribir((db) => {
    db.usuarios.push({
      id,
      rol: 'terapeuta',
      nombre,
      // Como el resto del equipo y la API: "Lucía Ferrer" → "Lucía F.".
      nombreCorto: nombre.includes(' ') ? `${nombre.split(' ')[0]} ${nombre.split(' ').at(-1)![0]!.toUpperCase()}.` : nombre,
      iniciales: iniciales(nombre),
      email,
      requiere2Pasos: true,
      dosPasosActiva: false,
      disciplina: d.disciplina,
      ninosACargo: 0,
    })
  })
  await latencia(null, 500)
  return { id }
}

export async function cambiarDisciplina(id: string, disciplina: Disciplina): Promise<void> {
  contexto()
  terapeuta(id)
  if (!(disciplina in DISCIPLINAS)) throw new ApiError('desconocido', 'Disciplina no válida')
  exigirConexion()
  escribir((db) => {
    db.usuarios.find((u) => u.id === id)!.disciplina = disciplina
  })
  await latencia(null, 300)
}

/** Desactivar impide ingresar; los planes y registros de los niños y niñas se conservan. */
export async function cambiarEstado(id: string, activo: boolean): Promise<void> {
  contexto()
  terapeuta(id)
  exigirConexion()
  escribir((db) => {
    db.usuarios.find((u) => u.id === id)!.activo = activo
  })
  await latencia(null, 400)
}

/** F07 — Mi cuenta. */
export async function cuenta(): Promise<{ usuario: Usuario }> {
  const { yo } = contexto()
  return latencia({ usuario: yo })
}
