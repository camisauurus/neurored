import { DISCIPLINAS } from '../disciplinas'
import { ApiError } from '../errors'
import type {
  Alerta,
  BorradorFamilia,
  Disciplina,
  Estrategia,
  EventoHistorial,
  FuenteCitada,
  MotivoRechazo,
  Nino,
  Objetivo,
  OrientacionAula,
  Propuesta,
  Registro,
  ResultadoTarea,
  TareaHogar,
  Traduccion,
  Usuario,
} from '../types'
import { ahoraISO, diasEntre, fmtCorto, fmtHora, hoyISO, sumarDias } from '@/lib/fechas'
import { exigirConexion, usuarioActual } from './sesion'
import { escribir, latencia, leer, type MockDb } from './store'

/**
 * Servicios de la terapeuta (C01–C20). Cada llamada revisa la sesión, el rol y que
 * el niño o niña esté vinculado con consentimiento vigente: si no, responde
 * "sin permiso", exista o no el registro (deny by default, RNF03).
 *
 * Comparten el almacén con la familia: aprobar una traducción crea la tarea que
 * la familia ve en su inicio, y lo que la familia registra aparece en Pendientes.
 */

export const MAX_RESPUESTA_SESION = 600
export const MAX_PREGUNTA = 300

/** Lo que tarda el Agente Analista en la demo (C10: "Suele tardar menos de 10 segundos"). */
const DEMORA_ANALISTA_MS = 2500

// ---------- utilidades internas ----------

function contexto() {
  const usuario = usuarioActual()
  if (usuario.rol !== 'terapeuta') throw new ApiError('sin_permiso')
  return { usuario }
}

/** Niños y niñas con vínculo vigente y consentimiento de la familia para esta terapeuta. */
function idsPermitidos(usuarioId: string, db: MockDb = leer()): string[] {
  return db.vinculos
    .filter((v) => v.usuarioId === usuarioId && v.vigente)
    .map((v) => v.ninoId)
    .filter((ninoId) =>
      db.consentimientos.some(
        (c) => c.ninoId === ninoId && c.actor === 'terapeuta' && c.usuarioId === usuarioId && c.otorgadoEn && !c.revocadoEn,
      ),
    )
}

function ninoPermitido(usuarioId: string, ninoId: string): Nino {
  const nino = leer().ninos.find((n) => n.id === ninoId)
  if (!nino || !idsPermitidos(usuarioId).includes(ninoId)) throw new ApiError('sin_permiso')
  return nino
}

function usuario(id: string): Usuario | undefined {
  return leer().usuarios.find((u) => u.id === id)
}

function nombre(id: string): string {
  return usuario(id)?.nombreCorto ?? 'La familia'
}

/** "T.O. Daniela M." */
function firma(u: Usuario): string {
  return u.disciplina ? `${DISCIPLINAS[u.disciplina].sigla} ${u.nombre}` : u.nombre
}

/** Persona cuidadora vinculada (para "Marcela verá el informe…"). */
function cuidadoraDe(ninoId: string): Usuario | undefined {
  const db = leer()
  return db.vinculos
    .filter((v) => v.ninoId === ninoId && v.vigente)
    .map((v) => usuario(v.usuarioId))
    .find((u) => u?.rol === 'cuidador')
}

/** Docente vinculado con permiso vigente de la familia (C16). */
function docenteDe(ninoId: string): Usuario | undefined {
  const db = leer()
  const c = db.consentimientos.find((x) => x.ninoId === ninoId && x.actor === 'escuela' && x.usuarioId && x.otorgadoEn && !x.revocadoEn)
  return c?.usuarioId ? usuario(c.usuarioId) : undefined
}

const RESULTADO_TEXTO: Record<ResultadoTarea, string> = {
  funciono: 'Funcionó',
  no_funciono: 'No funcionó',
  no_pude: 'No pude hacerla',
}

const corta = (d: Disciplina) => DISCIPLINAS[d].corta

function enSemana(fecha: string, hoy: string) {
  const d = diasEntre(fecha, hoy)
  return d >= 0 && d < 7
}

function evento(db: MockDb, ninoId: string, autor: string, accion: string, detalle?: string) {
  db.historial.push({ id: `h-${Date.now()}-${db.historial.length}`, ninoId, fecha: ahoraISO(), autor, accion, detalle })
}

/** Primera oración de un texto ("Pedir otra versión": el Agente Traductor la propone más breve). */
function primeraOracion(texto: string): string {
  const m = texto.match(/^.+?[.!?](\s|$)/)
  return (m ? m[0] : texto).trim()
}

function pendientesDe(ninoId: string, db: MockDb = leer()): number {
  return (
    db.propuestas.filter((p) => p.ninoId === ninoId && p.estado === 'pendiente').length +
    db.informes.filter((i) => i.ninoId === ninoId && i.estado === 'pendiente').length +
    db.orientaciones.filter((o) => o.ninoId === ninoId && o.estado === 'pendiente').length +
    db.alertas.filter((a) => a.ninoId === ninoId && !a.revisada).length
  )
}

// ---------- Pendientes (C01–C02) ----------

export type TipoPendiente = 'alerta' | 'propuesta' | 'traduccion' | 'orientacion'

export interface ItemPendiente {
  tipo: TipoPendiente
  id: string
  ninoId: string
  inicial: string
  titulo: string
  detalle: string
  urgente: boolean
  fecha: string
  to: string
}

export interface ItemActividad {
  id: string
  ninoId: string
  inicial: string
  origen: 'hogar' | 'escuela'
  fecha: string
  titulo: string
  detalle: string
  to: string
}

export interface ResumenPendientes {
  terapeuta: string
  contadores: { propuestas: number; traducciones: number; alertas: number; registros: number }
  porRevisar: ItemPendiente[]
  desdeHogarYEscuela: ItemActividad[]
}

export async function pendientes(): Promise<ResumenPendientes> {
  const { usuario: yo } = contexto()
  const db = leer()
  const ids = idsPermitidos(yo.id, db)
  const inicial = (id: string) => db.ninos.find((n) => n.id === id)?.inicial ?? ''
  const mios = <T extends { ninoId: string }>(xs: T[]) => xs.filter((x) => ids.includes(x.ninoId))

  const alertas = mios(db.alertas).filter((a) => !a.revisada)
  const propuestas = mios(db.propuestas).filter((p) => p.estado === 'pendiente')
  const traducciones = mios(db.informes).filter((i) => i.estado === 'pendiente')
  const orientaciones = mios(db.orientaciones).filter((o) => o.estado === 'pendiente')
  const hogar = mios(db.registros).filter((r) => !r.vistoPorTerapeuta)
  const escuela = mios(db.registrosEquipo).filter((r) => r.tipo === 'observacion_escolar' && !r.vistoPorTerapeuta)

  const porRevisar: ItemPendiente[] = [
    ...alertas
      .sort((a, b) => Number(b.urgente) - Number(a.urgente) || b.creadaEn.localeCompare(a.creadaEn))
      .map((a) => ({
        tipo: 'alerta' as const,
        id: a.id,
        ninoId: a.ninoId,
        inicial: inicial(a.ninoId),
        titulo: a.origen === 'conflicto' ? `Alerta: ${a.conflicto ? 'indicación de salud' : a.titulo.toLowerCase()}` : a.titulo,
        detalle: a.origen === 'familia_duda' ? 'Duda de la familia' : a.detalle,
        urgente: a.urgente,
        fecha: a.creadaEn,
        to: `/terapeuta/alertas/${a.id}`,
      })),
    ...propuestas.map((p) => ({
      tipo: 'propuesta' as const,
      id: p.id,
      ninoId: p.ninoId,
      inicial: inicial(p.ninoId),
      titulo: 'Propuesta del Analista',
      detalle: p.titulo,
      urgente: false,
      fecha: p.creadaEn,
      to: `/terapeuta/propuestas/${p.id}`,
    })),
    ...traducciones.map((t) => ({
      tipo: 'traduccion' as const,
      id: t.id,
      ninoId: t.ninoId,
      inicial: inicial(t.ninoId),
      titulo: 'Traducción para la familia',
      detalle: `Informe ${corta(t.disciplina)} ${fmtCorto(t.periodoHasta)}`,
      urgente: false,
      fecha: t.creadaEn,
      to: `/terapeuta/traducciones/${t.id}`,
    })),
    ...orientaciones.map((o) => ({
      tipo: 'orientacion' as const,
      id: o.id,
      ninoId: o.ninoId,
      inicial: inicial(o.ninoId),
      titulo: 'Orientación para el aula',
      detalle: o.titulo,
      urgente: false,
      fecha: o.creadaEn,
      to: `/terapeuta/orientaciones/${o.id}`,
    })),
  ]

  const desdeHogarYEscuela: ItemActividad[] = [
    ...hogar.map((r) => {
      const tarea = db.tareas.find((t) => t.id === r.tareaId)
      const autor = usuario(r.autorId)?.nombreCorto ?? 'La familia'
      return {
        id: r.id,
        ninoId: r.ninoId,
        inicial: inicial(r.ninoId),
        origen: 'hogar' as const,
        fecha: r.creadoEn,
        titulo: autor === 'La familia' ? RESULTADO_TEXTO[r.resultado] : `${autor} registró: ${RESULTADO_TEXTO[r.resultado]}`,
        detalle: tarea?.titulo ?? 'Tarea para la casa',
        to: `/terapeuta/ninos/${r.ninoId}/registros`,
      }
    }),
    ...escuela.map((r) => ({
      id: r.id,
      ninoId: r.ninoId,
      inicial: inicial(r.ninoId),
      origen: 'escuela' as const,
      fecha: r.fecha,
      titulo: r.titulo,
      detalle: nombre(r.autorId),
      to: `/terapeuta/ninos/${r.ninoId}/registros`,
    })),
  ]
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
    .slice(0, 6)

  return latencia({
    terapeuta: firma(yo),
    contadores: {
      propuestas: propuestas.length,
      traducciones: traducciones.length,
      alertas: alertas.length,
      registros: hogar.length,
    },
    porRevisar,
    desdeHogarYEscuela,
  })
}

// ---------- Niños y niñas (C03) ----------

export interface FilaNino {
  nino: Nino
  /** "TO, Fono, Psicología" */
  equipo: string
  pendientes: number
}

export async function ninos(): Promise<FilaNino[]> {
  const { usuario: yo } = contexto()
  const db = leer()
  return latencia(
    idsPermitidos(yo.id, db)
      .map((id) => db.ninos.find((n) => n.id === id)!)
      .map((nino) => ({ nino, equipo: nino.equipo.map(corta).join(', '), pendientes: pendientesDe(nino.id, db) })),
  )
}

// ---------- Ficha y plan vivo (C04–C06) ----------

export interface ItemRegistro {
  id: string
  tipo: 'sesion' | 'hogar' | 'escuela' | 'salud'
  fecha: string
  /** "Sesión TO", "Hogar", "Escuela", "Salud". */
  etiqueta: string
  titulo: string
  detalle: string
}

function lineaDeTiempo(ninoId: string, db: MockDb = leer()): ItemRegistro[] {
  const hogar: ItemRegistro[] = db.registros
    .filter((r) => r.ninoId === ninoId)
    .map((r) => {
      const tarea = db.tareas.find((t) => t.id === r.tareaId)
      const autor = usuario(r.autorId)?.nombreCorto ?? 'La familia'
      return {
        id: r.id,
        tipo: 'hogar',
        fecha: r.creadoEn,
        etiqueta: 'Hogar',
        titulo: `${RESULTADO_TEXTO[r.resultado]}: ${(tarea?.titulo ?? 'tarea').toLowerCase()}`,
        detalle: r.observacion ? `${autor}: “${r.observacion}”` : `${autor} no dejó comentario.`,
      }
    })
  const equipo: ItemRegistro[] = db.registrosEquipo
    .filter((r) => r.ninoId === ninoId)
    .map((r) => {
      const autor = nombre(r.autorId)
      // El nombre puede terminar en punto ("Prof. Rodrigo A."): no se agrega otro.
      const firmar = (texto: string) => (autor.endsWith('.') ? `${texto} ${autor}` : `${texto} ${autor}.`)
      if (r.tipo === 'sesion')
        return {
          id: r.id,
          tipo: 'sesion',
          fecha: r.fecha,
          etiqueta: `Sesión ${r.disciplina ? corta(r.disciplina) : ''}`.trim(),
          titulo: r.titulo,
          detalle: firmar(primeraOracion(r.detalle)),
        }
      if (r.tipo === 'observacion_escolar')
        return { id: r.id, tipo: 'escuela', fecha: r.fecha, etiqueta: 'Escuela', titulo: r.titulo, detalle: firmar(r.detalle) }
      return {
        id: r.id,
        tipo: 'salud',
        fecha: r.fecha,
        etiqueta: 'Salud',
        titulo: r.titulo,
        detalle: r.visibleFamilia
          ? firmar(r.detalle)
          : firmar('Visible solo para el equipo hasta su revisión.'),
      }
    })
  return [...hogar, ...equipo].sort((a, b) => b.fecha.localeCompare(a.fecha))
}

export interface Ficha {
  nino: Nino
  /** Último cambio en el plan o en los registros. */
  actualizado: string | null
  objetivo: Objetivo | null
  objetivos: Objetivo[]
  estrategias: (Estrategia & { disciplinaNombre: string })[]
  hogar: {
    limite: number
    registradasSemana: number
    ultimo: { resultado: ResultadoTarea; fecha: string } | null
  }
  actividad: ItemRegistro[]
}

export async function ficha(ninoId: string): Promise<Ficha> {
  const { usuario: yo } = contexto()
  const nino = ninoPermitido(yo.id, ninoId)
  const db = leer()
  const hoy = hoyISO()
  const objetivos = db.objetivos.filter((o) => o.ninoId === ninoId)
  const regsHogar = db.registros.filter((r) => r.ninoId === ninoId).sort((a, b) => b.creadoEn.localeCompare(a.creadoEn))
  const actividad = lineaDeTiempo(ninoId, db)
  const fechas = [actividad[0]?.fecha, ...db.historial.filter((h) => h.ninoId === ninoId).map((h) => h.fecha)].filter(
    (f): f is string => !!f,
  )
  return latencia({
    nino,
    actualizado: fechas.sort().at(-1) ?? null,
    objetivo: objetivos[0] ?? null,
    objetivos,
    estrategias: db.estrategias
      .filter((e) => e.ninoId === ninoId && e.activa)
      .map((e) => ({ ...e, disciplinaNombre: DISCIPLINAS[e.disciplina].nombre })),
    hogar: {
      limite: db.limitesSemana[ninoId] ?? 3,
      registradasSemana: regsHogar.filter((r) => enSemana(r.fecha, hoy)).length,
      ultimo: regsHogar[0] ? { resultado: regsHogar[0].resultado, fecha: regsHogar[0].fecha } : null,
    },
    actividad: actividad.slice(0, 3),
  })
}

/** C05. Abrir los registros los marca como vistos (dejan de contar en Pendientes). */
export async function registros(ninoId: string): Promise<{ nino: Nino; items: ItemRegistro[] }> {
  const { usuario: yo } = contexto()
  const nino = ninoPermitido(yo.id, ninoId)
  const items = lineaDeTiempo(ninoId)
  escribir((db) => {
    db.registros.forEach((r) => {
      if (r.ninoId === ninoId) r.vistoPorTerapeuta = true
    })
    db.registrosEquipo.forEach((r) => {
      if (r.ninoId === ninoId) r.vistoPorTerapeuta = true
    })
  })
  return latencia({ nino, items })
}

export async function historial(ninoId: string): Promise<{ nino: Nino; eventos: EventoHistorial[] }> {
  const { usuario: yo } = contexto()
  const nino = ninoPermitido(yo.id, ninoId)
  return latencia({
    nino,
    eventos: leer()
      .historial.filter((h) => h.ninoId === ninoId)
      .sort((a, b) => b.fecha.localeCompare(a.fecha)),
  })
}

/** "Cambiar máximo semanal" (C04): de 1 a 3 tareas por semana (RNF08). */
export async function cambiarLimite(ninoId: string, limite: number): Promise<void> {
  const { usuario: yo } = contexto()
  ninoPermitido(yo.id, ninoId)
  if (!Number.isInteger(limite) || limite < 1 || limite > 3) throw new ApiError('desconocido', 'Límite fuera de rango')
  exigirConexion()
  escribir((db) => {
    const antes = db.limitesSemana[ninoId] ?? 3
    db.limitesSemana[ninoId] = limite
    evento(db, ninoId, yo.nombre, 'Cambió el máximo semanal de tareas', `De ${antes} a ${limite} tareas.`)
  })
  await latencia(null, 300)
}

// ---------- Documentos del caso (C21–C23) ----------

export const MAX_DOCUMENTO_BYTES = 10 * 1024 * 1024
export const MAX_TITULO_DOCUMENTO = 120

export interface Documento {
  id: string
  titulo: string
  /** Nombre del archivo, siempre con extensión .pdf. */
  nombre: string
  /** Bytes. */
  tamano: number
  subidoEn: string
  autor: string
}

export interface DatosDocumento {
  titulo: string
  nombre: string
  archivo: Blob
}

/** Motivos de rechazo de un archivo; la API los entrega en `detalle.motivo` con el código `datos_invalidos`. */
export type MotivoDocumento = 'titulo' | 'vacio' | 'muy_grande' | 'no_es_pdf' | 'pdf_incompleto' | 'pdf_activo'

/** El contenido de los PDF de la demo: solo en memoria (no cabe en localStorage); se pierde al recargar. */
const archivosDemo = new Map<string, Blob>()

const rechazo = (motivo: MotivoDocumento) => new ApiError('desconocido', 'datos_invalidos', { codigo: 'datos_invalidos', motivo })

export async function documentos(ninoId: string): Promise<{ nino: Nino; documentos: Documento[] }> {
  const { usuario: yo } = contexto()
  const nino = ninoPermitido(yo.id, ninoId)
  const lista = (leer().documentos ?? [])
    .filter((d) => d.ninoId === ninoId)
    .reverse() // lo más nuevo primero también dentro del mismo minuto
    .sort((a, b) => b.subidoEn.localeCompare(a.subidoEn))
    .map((d): Documento => ({ id: d.id, titulo: d.titulo, nombre: d.nombre, tamano: d.tamano, subidoEn: d.subidoEn, autor: d.autor }))
  return latencia({ nino, documentos: lista })
}

/** Subir un informe en PDF (máx. 10 MB). La API además rechaza los PDF con contenido activo. */
export async function subirDocumento(ninoId: string, datos: DatosDocumento): Promise<Documento> {
  const { usuario: yo } = contexto()
  ninoPermitido(yo.id, ninoId)
  const titulo = datos.titulo.replace(/\s+/g, ' ').trim()
  if (!titulo || titulo.length > MAX_TITULO_DOCUMENTO) throw rechazo('titulo')
  if (datos.archivo.size === 0) throw rechazo('vacio')
  if (datos.archivo.size > MAX_DOCUMENTO_BYTES) throw rechazo('muy_grande')
  const firma = new TextDecoder().decode(await datos.archivo.slice(0, 5).arrayBuffer())
  if (firma !== '%PDF-') throw rechazo('no_es_pdf')
  exigirConexion()
  const base = (datos.nombre.split(/[\\/]/).pop() ?? '').replace(/\.pdf$/i, '').trim()
  const doc: Documento = {
    id: `doc-${Date.now()}-${archivosDemo.size}`,
    titulo,
    nombre: `${base || 'documento'}.pdf`,
    tamano: datos.archivo.size,
    subidoEn: ahoraISO(),
    autor: yo.nombreCorto,
  }
  archivosDemo.set(doc.id, datos.archivo)
  escribir((db) => {
    ;(db.documentos ??= []).push({ ...doc, ninoId })
    evento(db, ninoId, yo.nombre, 'Subió un documento', `PDF de ${Math.max(1, Math.round(doc.tamano / 1024))} KB.`)
  })
  return latencia(doc, 600)
}

export async function descargarDocumento(id: string): Promise<{ nombre: string; archivo: Blob }> {
  const { usuario: yo } = contexto()
  const doc = (leer().documentos ?? []).find((d) => d.id === id)
  if (!doc) throw new ApiError('sin_permiso')
  ninoPermitido(yo.id, doc.ninoId)
  const archivo = archivosDemo.get(id)
  // Tras recargar la página la demo ya no tiene el contenido.
  if (!archivo) throw new ApiError('no_encontrado')
  return latencia({ nombre: doc.nombre, archivo })
}

// ---------- Registrar sesión (C07–C08) ----------

export interface DatosSesion {
  fecha: string
  disciplina: Disciplina
  objetivoId?: string
  estrategiaId?: string
  respuesta: string
  recomendacionCasa?: string
}

export async function registrarSesion(ninoId: string, datos: DatosSesion): Promise<Registro> {
  const { usuario: yo } = contexto()
  const nino = ninoPermitido(yo.id, ninoId)
  exigirConexion()
  const respuesta = datos.respuesta.trim()
  if (!respuesta || respuesta.length > MAX_RESPUESTA_SESION) throw new ApiError('desconocido', 'Respuesta inválida')
  if (!nino.equipo.includes(datos.disciplina)) throw new ApiError('desconocido', 'Disciplina fuera del equipo')
  const db = leer()
  const estrategia = db.estrategias.find((e) => e.id === datos.estrategiaId && e.ninoId === ninoId)
  const objetivo = db.objetivos.find((o) => o.id === datos.objetivoId && o.ninoId === ninoId)
  const registro: Registro = {
    id: `s-${Date.now()}`,
    ninoId,
    tipo: 'sesion',
    autorId: yo.id,
    disciplina: datos.disciplina,
    fecha: `${datos.fecha}T${fmtHora(ahoraISO())}`,
    titulo: estrategia?.titulo ?? `Sesión de ${DISCIPLINAS[datos.disciplina].nombre.toLowerCase()}`,
    detalle: respuesta,
    objetivoId: objetivo?.id,
    estrategiaId: estrategia?.id,
    recomendacionCasa: datos.recomendacionCasa?.trim() || undefined,
    vistoPorTerapeuta: true,
  }
  escribir((d) => {
    d.registrosEquipo.push(registro)
    evento(d, ninoId, yo.nombre, `Registró sesión de ${corta(datos.disciplina)}`)
  })
  return latencia(registro, 500)
}

// ---------- Agente Analista (C09–C12, C19) ----------

export type TipoFuente = FuenteCitada['tipo']

export async function fuentesDisponibles(ninoId: string): Promise<{ nino: Nino; conteo: Record<TipoFuente, number> }> {
  const { usuario: yo } = contexto()
  const nino = ninoPermitido(yo.id, ninoId)
  const db = leer()
  const eq = db.registrosEquipo.filter((r) => r.ninoId === ninoId)
  return latencia({
    nino,
    conteo: {
      sesion: eq.filter((r) => r.tipo === 'sesion').length,
      hogar: db.registros.filter((r) => r.ninoId === ninoId).length,
      escuela: eq.filter((r) => r.tipo === 'observacion_escolar').length,
      salud: eq.filter((r) => r.tipo === 'indicacion_salud').length,
    },
  })
}

/** Respuesta simulada del Agente Analista: cita solo registros reales del niño o niña y de las fuentes elegidas. */
function generarPropuesta(nino: Nino, yo: Usuario, pregunta: string, tipos: TipoFuente[]): Propuesta {
  const db = leer()
  const activas = db.estrategias.filter((e) => e.ninoId === nino.id && e.activa)
  const palabras = pregunta.toLowerCase().split(/\W+/u).filter((p) => p.length > 4)
  const estrategia =
    activas.find((e) => palabras.some((p) => e.titulo.toLowerCase().includes(p))) ??
    activas.find((e) => e.disciplina === yo.disciplina) ??
    activas[0]
  if (!estrategia) throw new ApiError('desconocido', 'Sin estrategias activas')

  const eq = db.registrosEquipo.filter((r) => r.ninoId === nino.id).sort((a, b) => b.fecha.localeCompare(a.fecha))
  const fuentes: FuenteCitada[] = []
  const sesion = eq.find((r) => r.tipo === 'sesion')
  if (tipos.includes('sesion') && sesion)
    fuentes.push({
      tipo: 'sesion',
      id: sesion.id,
      titulo: `Sesión ${sesion.disciplina ? corta(sesion.disciplina) : ''} · ${fmtCorto(sesion.fecha)}`,
      fragmento: primeraOracion(sesion.detalle).toLowerCase(),
    })
  const hogar = db.registros.filter((r) => r.ninoId === nino.id && diasEntre(r.fecha, hoyISO()) < 14)
  if (tipos.includes('hogar') && hogar.length) {
    const ultimo = [...hogar].sort((a, b) => b.fecha.localeCompare(a.fecha))[0]
    fuentes.push({
      tipo: 'hogar',
      id: ultimo.id,
      titulo: `Registro del hogar · ${fmtCorto(ultimo.fecha)}`,
      fragmento: `Funcionó ${hogar.filter((r) => r.resultado === 'funciono').length} de ${hogar.length} días`,
    })
  }
  const aula = eq.find((r) => r.tipo === 'observacion_escolar')
  if (tipos.includes('escuela') && aula)
    fuentes.push({ tipo: 'escuela', id: aula.id, titulo: `Observación del aula · ${fmtCorto(aula.fecha)}`, fragmento: aula.detalle })
  const salud = eq.find((r) => r.tipo === 'indicacion_salud')
  if (tipos.includes('salud') && salud)
    fuentes.push({ tipo: 'salud', id: salud.id, titulo: `Indicación de salud · ${fmtCorto(salud.fecha)}`, fragmento: primeraOracion(salud.detalle) })
  if (!fuentes.length) throw new ApiError('desconocido', 'Sin registros en las fuentes elegidas')

  const titulo = estrategia.titulo
  const docente = docenteDe(nino.id)
  return {
    id: `p-${Date.now()}`,
    ninoId: nino.id,
    pregunta,
    titulo: `${titulo} también en casa`,
    detalle: `Mantener "${titulo.toLowerCase()}" y sumarla a la rutina de la casa${docente ? ' y del aula' : ''} durante dos semanas, revisando los registros.`,
    porQue: fuentes.map((f) => `${f.titulo}: ${f.fragmento.replace(/[.\s]+$/, '')}`).join('; ') + '.',
    fuentes,
    estrategiaId: estrategia.id,
    disciplina: estrategia.disciplina,
    paraFamilia: {
      resumen: `Vamos a probar en casa algo que funciona en las sesiones: ${titulo.toLowerCase()}.`,
      loQueVimos: `En las sesiones, ${nino.inicial} responde bien cuando hacemos esto: ${estrategia.descripcion.toLowerCase()}`,
      loQueVamosAProbar: 'Hacerlo también en casa durante las próximas dos semanas.',
      comoAyudarEnCasa: `${estrategia.descripcion} Después, marque en NeuroRed cómo resultó.`,
    },
    tarea: {
      estrategiaId: estrategia.id,
      titulo,
      momento: 'cuando le acomode a la familia',
      proposito: estrategia.descripcion,
      duracionMin: 5,
      materiales: [],
      pasos: [estrategia.descripcion, 'Después, marque en NeuroRed cómo resultó.'],
      diasPorSemana: 2,
      diasSemana: [1, 3, 5],
      terminosGlosario: [],
      icono: 'movimiento',
    },
    aula: docente
      ? { titulo, descripcion: estrategia.descripcion, queObservar: 'Cuánto tiempo se mantiene en la actividad después de aplicar la estrategia.' }
      : undefined,
    estado: 'pendiente',
    creadaEn: ahoraISO(),
  }
}

/**
 * C10: el Analista revisa los registros. Sin conexión no responde (C19) y el plan no cambia.
 * "Cancelar" corta la espera y no se guarda nada.
 */
export async function pedirPropuesta(
  ninoId: string,
  datos: { pregunta: string; fuentes: TipoFuente[] },
  signal?: AbortSignal,
): Promise<Propuesta> {
  const { usuario: yo } = contexto()
  const nino = ninoPermitido(yo.id, ninoId)
  const pregunta = datos.pregunta.trim()
  if (!pregunta || pregunta.length > MAX_PREGUNTA) throw new ApiError('desconocido', 'Pregunta inválida')
  if (!datos.fuentes.length) throw new ApiError('desconocido', 'Sin fuentes')
  await new Promise((r) => setTimeout(r, DEMORA_ANALISTA_MS))
  if (signal?.aborted) throw new ApiError('cancelado')
  exigirConexion()
  const propuesta = generarPropuesta(nino, yo, pregunta, datos.fuentes)
  escribir((db) => {
    db.propuestas.push(propuesta)
    evento(db, ninoId, 'Agente Analista', 'Generó una propuesta', `${propuesta.fuentes.length} fuentes citadas.`)
  })
  return latencia(propuesta, 0)
}

function propuestaPermitida(usuarioId: string, id: string): Propuesta {
  const p = leer().propuestas.find((x) => x.id === id)
  if (!p) throw new ApiError('sin_permiso')
  ninoPermitido(usuarioId, p.ninoId)
  return p
}

export async function propuesta(id: string): Promise<{ propuesta: Propuesta; nino: Nino }> {
  const { usuario: yo } = contexto()
  const p = propuestaPermitida(yo.id, id)
  return latencia({ propuesta: p, nino: ninoPermitido(yo.id, p.ninoId) })
}

/**
 * Aprobar (C11): queda registrado quién y cuándo, y el Agente Traductor prepara
 * la versión para la familia (C13) y, si hay docente con permiso, la del aula (C16).
 */
export async function aprobarPropuesta(id: string): Promise<{ traduccionId: string }> {
  const { usuario: yo } = contexto()
  const p = propuestaPermitida(yo.id, id)
  if (p.estado !== 'pendiente') throw new ApiError('desconocido', 'La propuesta ya fue decidida')
  exigirConexion()
  const ahora = ahoraISO()
  const hoy = hoyISO()
  const traduccion: Traduccion = {
    id: `inf-${Date.now()}`,
    ninoId: p.ninoId,
    disciplina: p.disciplina,
    periodoDesde: sumarDias(hoy, -7),
    periodoHasta: hoy,
    titulo: 'Lo que vamos a probar',
    ...p.paraFamilia,
    textoOriginal: `${p.detalle} ${p.porQue}`,
    terminosGlosario: p.tarea?.terminosGlosario ?? [],
    tareaPropuesta: p.tarea,
    comparacion: [],
    fuentes: p.fuentes.map((f) => f.titulo.replace(' · ', ' ')),
    propuestaId: p.id,
    version: 1,
    nivel: 'basico',
    estado: 'pendiente',
    creadaEn: ahora,
    leidaPorFamilia: false,
  }
  const docente = docenteDe(p.ninoId)
  escribir((db) => {
    const x = db.propuestas.find((k) => k.id === id)!
    x.estado = 'aprobada'
    x.decididaPor = yo.id
    x.decididaEn = ahora
    db.informes.push(traduccion)
    if (p.aula && docente)
      db.orientaciones.push({
        id: `oa-${Date.now()}`,
        ninoId: p.ninoId,
        docenteId: docente.id,
        propuestaId: p.id,
        ...p.aula,
        estado: 'pendiente',
        creadaEn: ahora,
        version: 1,
      })
    evento(db, p.ninoId, yo.nombre, 'Aprobó propuesta del Analista', `${p.titulo}.`)
    evento(db, p.ninoId, 'Agente Traductor', 'Preparó la versión para la familia', 'Pendiente de aprobación.')
  })
  return latencia({ traduccionId: traduccion.id }, 500)
}

export const MOTIVOS_RECHAZO: Record<MotivoRechazo, string> = {
  no_calza: 'No calza con el objetivo',
  faltan_datos: 'Faltan datos',
  contradice: 'Contradice otra estrategia',
  otro: 'Otro motivo',
}

/** Rechazar (C12): el motivo vuelve al Analista para mejorar la próxima propuesta. El plan no cambia. */
export async function rechazarPropuesta(id: string, datos: { motivo: MotivoRechazo; comentario?: string }): Promise<void> {
  const { usuario: yo } = contexto()
  const p = propuestaPermitida(yo.id, id)
  if (p.estado !== 'pendiente') throw new ApiError('desconocido', 'La propuesta ya fue decidida')
  if (!(datos.motivo in MOTIVOS_RECHAZO)) throw new ApiError('desconocido', 'Motivo inválido')
  exigirConexion()
  escribir((db) => {
    const x = db.propuestas.find((k) => k.id === id)!
    x.estado = 'rechazada'
    x.decididaPor = yo.id
    x.decididaEn = ahoraISO()
    x.motivoRechazo = datos.motivo
    x.comentarioRechazo = datos.comentario?.trim() || undefined
    evento(db, p.ninoId, yo.nombre, 'Rechazó propuesta del Analista', `${MOTIVOS_RECHAZO[datos.motivo]}.`)
  })
  await latencia(null, 400)
}

// ---------- Traducción para la familia (C13–C15) ----------

function traduccionPermitida(usuarioId: string, id: string): Traduccion {
  const t = leer().informes.find((x) => x.id === id)
  if (!t) throw new ApiError('sin_permiso')
  ninoPermitido(usuarioId, t.ninoId)
  return t
}

export interface DetalleTraduccion {
  traduccion: Traduccion
  nino: Nino
  /** Nombre corto de la persona cuidadora ("Marcela"). */
  familia: string | null
  disciplinaNombre: string
  aprobadaPor: string | null
}

export async function traduccion(id: string): Promise<DetalleTraduccion> {
  const { usuario: yo } = contexto()
  const t = traduccionPermitida(yo.id, id)
  return latencia({
    traduccion: t,
    nino: ninoPermitido(yo.id, t.ninoId),
    familia: cuidadoraDe(t.ninoId)?.nombreCorto ?? null,
    disciplinaNombre: DISCIPLINAS[t.disciplina].nombre,
    aprobadaPor: t.aprobadaPor ? (usuario(t.aprobadaPor)?.nombre ?? null) : null,
  })
}

export interface Publicacion {
  familia: string | null
  aprobadaPor: string
  aprobadaEn: string
  /** Orientación para el aula del mismo niño o niña aún por aprobar (C15). */
  orientacionId: string | null
}

/** Aprobar y publicar (C13 → C15): la familia lo ve recién ahora, con la tarea nueva si la hay. */
export async function aprobarTraduccion(id: string): Promise<Publicacion> {
  const { usuario: yo } = contexto()
  const t = traduccionPermitida(yo.id, id)
  if (t.estado !== 'pendiente') throw new ApiError('desconocido', 'La traducción ya fue decidida')
  exigirConexion()
  const ahora = ahoraISO()
  escribir((db) => {
    const x = db.informes.find((k) => k.id === id)!
    if (x.tareaPropuesta) {
      const tarea: TareaHogar = {
        id: `t-${Date.now()}`,
        ninoId: x.ninoId,
        ...x.tareaPropuesta,
        aprobadaPor: yo.id,
        aprobadaEn: hoyISO(),
        activa: true,
      }
      db.tareas.push(tarea)
      x.tareaId = tarea.id
    }
    x.estado = 'aprobada'
    x.aprobadaPor = yo.id
    x.aprobadaEn = ahora
    x.leidaPorFamilia = false
    evento(db, x.ninoId, yo.nombre, `Aprobó la traducción del informe ${corta(x.disciplina)}`, 'Publicada para la familia en nivel básico.')
  })
  const orientacion = leer().orientaciones.find((o) => o.ninoId === t.ninoId && o.estado === 'pendiente')
  return latencia(
    { familia: cuidadoraDe(t.ninoId)?.nombreCorto ?? null, aprobadaPor: yo.nombre, aprobadaEn: ahora, orientacionId: orientacion?.id ?? null },
    500,
  )
}

export async function editarTraduccion(id: string, texto: BorradorFamilia): Promise<void> {
  const { usuario: yo } = contexto()
  const t = traduccionPermitida(yo.id, id)
  if (t.estado !== 'pendiente') throw new ApiError('desconocido', 'La traducción ya fue decidida')
  const limpio = Object.fromEntries(Object.entries(texto).map(([k, v]) => [k, v.trim()])) as unknown as BorradorFamilia
  if (Object.values(limpio).some((v) => !v)) throw new ApiError('desconocido', 'Texto vacío')
  exigirConexion()
  escribir((db) => {
    Object.assign(db.informes.find((k) => k.id === id)!, limpio, { editadaPorTerapeuta: true })
  })
  await latencia(null, 300)
}

/** "Pedir otra versión": el Agente Traductor la reescribe más breve. Sigue pendiente. */
export async function otraVersionTraduccion(id: string): Promise<void> {
  const { usuario: yo } = contexto()
  const t = traduccionPermitida(yo.id, id)
  if (t.estado !== 'pendiente') throw new ApiError('desconocido', 'La traducción ya fue decidida')
  exigirConexion()
  escribir((db) => {
    const x = db.informes.find((k) => k.id === id)!
    x.loQueVimos = primeraOracion(x.loQueVimos)
    x.loQueVamosAProbar = primeraOracion(x.loQueVamosAProbar)
    x.comoAyudarEnCasa = primeraOracion(x.comoAyudarEnCasa)
    x.version += 1
    x.editadaPorTerapeuta = false
  })
  await latencia(null, 1200)
}

// ---------- Orientación para el aula (C16) ----------

function orientacionPermitida(usuarioId: string, id: string): OrientacionAula {
  const o = leer().orientaciones.find((x) => x.id === id)
  if (!o) throw new ApiError('sin_permiso')
  ninoPermitido(usuarioId, o.ninoId)
  return o
}

export async function orientacion(id: string): Promise<{ orientacion: OrientacionAula; nino: Nino; docente: string }> {
  const { usuario: yo } = contexto()
  const o = orientacionPermitida(yo.id, id)
  return latencia({ orientacion: o, nino: ninoPermitido(yo.id, o.ninoId), docente: nombre(o.docenteId) })
}

export async function aprobarOrientacion(id: string): Promise<void> {
  const { usuario: yo } = contexto()
  const o = orientacionPermitida(yo.id, id)
  if (o.estado !== 'pendiente') throw new ApiError('desconocido', 'La orientación ya fue decidida')
  exigirConexion()
  escribir((db) => {
    const x = db.orientaciones.find((k) => k.id === id)!
    x.estado = 'aprobada'
    x.aprobadaPor = yo.id
    x.aprobadaEn = ahoraISO()
    evento(db, x.ninoId, yo.nombre, 'Aprobó la orientación para el aula', `Enviada a ${nombre(x.docenteId)}.`)
  })
  await latencia(null, 400)
}

export async function editarOrientacion(id: string, texto: { titulo: string; descripcion: string; queObservar: string }): Promise<void> {
  const { usuario: yo } = contexto()
  const o = orientacionPermitida(yo.id, id)
  if (o.estado !== 'pendiente') throw new ApiError('desconocido', 'La orientación ya fue decidida')
  const limpio = { titulo: texto.titulo.trim(), descripcion: texto.descripcion.trim(), queObservar: texto.queObservar.trim() }
  if (!limpio.titulo || !limpio.descripcion || !limpio.queObservar) throw new ApiError('desconocido', 'Texto vacío')
  exigirConexion()
  escribir((db) => {
    Object.assign(db.orientaciones.find((k) => k.id === id)!, limpio)
  })
  await latencia(null, 300)
}

export async function otraVersionOrientacion(id: string): Promise<void> {
  const { usuario: yo } = contexto()
  const o = orientacionPermitida(yo.id, id)
  if (o.estado !== 'pendiente') throw new ApiError('desconocido', 'La orientación ya fue decidida')
  exigirConexion()
  escribir((db) => {
    const x = db.orientaciones.find((k) => k.id === id)!
    x.descripcion = primeraOracion(x.descripcion)
    x.queObservar = primeraOracion(x.queObservar)
    x.version += 1
  })
  await latencia(null, 1200)
}

// ---------- Alertas (C17–C18) ----------

export interface FilaAlerta extends Alerta {
  inicial: string
}

export async function alertas(): Promise<{ abiertas: FilaAlerta[]; revisadas: FilaAlerta[] }> {
  const { usuario: yo } = contexto()
  const db = leer()
  const ids = idsPermitidos(yo.id, db)
  const filas = db.alertas
    .filter((a) => ids.includes(a.ninoId))
    .map((a) => ({ ...a, inicial: db.ninos.find((n) => n.id === a.ninoId)?.inicial ?? '' }))
  return latencia({
    abiertas: filas
      .filter((a) => !a.revisada)
      .sort((a, b) => Number(b.urgente) - Number(a.urgente) || b.creadaEn.localeCompare(a.creadaEn)),
    revisadas: filas
      .filter((a) => a.revisada && diasEntre(a.revisadaEn ?? a.creadaEn, hoyISO()) <= 30)
      .sort((a, b) => (b.revisadaEn ?? '').localeCompare(a.revisadaEn ?? '')),
  })
}

export interface DetalleAlerta {
  alerta: Alerta
  nino: Nino
  /** A quién contactar: quien registró la indicación o la familia. */
  contacto: { nombre: string; email: string; telefono?: string } | null
}

function alertaPermitida(usuarioId: string, id: string): Alerta {
  const a = leer().alertas.find((x) => x.id === id)
  if (!a) throw new ApiError('sin_permiso')
  ninoPermitido(usuarioId, a.ninoId)
  return a
}

export async function alerta(id: string): Promise<DetalleAlerta> {
  const { usuario: yo } = contexto()
  const a = alertaPermitida(yo.id, id)
  const persona = a.conflicto ? usuario(a.conflicto.contactoId) : a.origen.startsWith('familia') ? cuidadoraDe(a.ninoId) : undefined
  return latencia({
    alerta: a,
    nino: ninoPermitido(yo.id, a.ninoId),
    contacto: persona ? { nombre: persona.nombreCorto, email: persona.email, telefono: persona.telefono } : null,
  })
}

export type AccionAlerta = 'ajustar' | 'publicar' | 'revisada'

const RESOLUCION: Record<AccionAlerta, string> = {
  ajustar: 'Se pidió una propuesta para ajustar la estrategia.',
  publicar: 'No hay conflicto: la indicación se publicó a la familia.',
  revisada: 'Revisada.',
}

/** C18: "Ajustar estrategia", "No hay conflicto: publicar a la familia" o marcar como revisada. */
export async function resolverAlerta(id: string, accion: AccionAlerta): Promise<void> {
  const { usuario: yo } = contexto()
  const a = alertaPermitida(yo.id, id)
  if (accion === 'publicar' && !a.conflicto) throw new ApiError('desconocido', 'Solo los conflictos se publican')
  exigirConexion()
  escribir((db) => {
    const x = db.alertas.find((k) => k.id === id)!
    x.revisada = true
    x.revisadaEn = ahoraISO()
    x.resolucion = RESOLUCION[accion]
    if (accion === 'publicar' && x.conflicto) {
      const reg = db.registrosEquipo.find((r) => r.id === x.conflicto!.registroId)
      if (reg) reg.visibleFamilia = true
    }
    evento(db, x.ninoId, yo.nombre, x.conflicto ? 'Revisó una alerta de conflicto' : 'Revisó una alerta', RESOLUCION[accion])
  })
  await latencia(null, 400)
}

// ---------- Mi cuenta (C20) ----------

export interface Notificaciones {
  propuestas: boolean
  alertas: boolean
  registros: boolean
}

export async function cuenta(): Promise<{ usuario: Usuario; disciplinaNombre: string | null; notificaciones: Notificaciones }> {
  const { usuario: yo } = contexto()
  return latencia({
    usuario: yo,
    disciplinaNombre: yo.disciplina ? DISCIPLINAS[yo.disciplina].nombre : null,
    notificaciones: leer().notificaciones[yo.id] ?? { propuestas: true, alertas: true, registros: true },
  })
}

export async function guardarNotificaciones(n: Notificaciones): Promise<void> {
  const { usuario: yo } = contexto()
  exigirConexion()
  escribir((db) => {
    db.notificaciones[yo.id] = { propuestas: !!n.propuestas, alertas: !!n.alertas, registros: !!n.registros }
  })
  await latencia(null, 300)
}
