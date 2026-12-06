/**
 * Puerto del Agente Analista. El backend solo le entrega fragmentos ya autorizados del niño o niña
 * en curso, seudonimizados (inicial, nunca nombre ni RUT), y el agente devuelve un borrador que
 * queda **pendiente** hasta que una terapeuta lo decide: ningún agente toma decisiones clínicas.
 *
 * `analistaSimulado` reproduce el comportamiento de la demo del frontend sin modelo de lenguaje.
 * El servicio de agentes en Python (FastAPI) implementará la misma interfaz.
 */

export type TipoFuente = 'sesion' | 'hogar' | 'escuela' | 'salud'

export interface FuenteCitada {
  tipo: TipoFuente
  id: string
  titulo: string
  fragmento: string
}

export interface EntradaAnalista {
  nino: { inicial: string }
  disciplinaTerapeuta: string | null
  pregunta: string
  tipos: TipoFuente[]
  estrategias: { id: string; disciplina: string; titulo: string; descripcion: string }[]
  /** Registros del equipo, la escuela y salud, del más reciente al más antiguo. */
  registros: { id: string; tipo: 'sesion' | 'observacion_escolar' | 'indicacion_salud'; disciplinaCorta: string | null; fecha: string; detalle: string }[]
  /** Registros del hogar de los últimos 14 días, del más reciente al más antiguo. */
  hogar: { id: string; fecha: string; resultado: 'funciono' | 'no_funciono' | 'no_pude' }[]
  hayDocente: boolean
}

export interface BorradorPropuesta {
  titulo: string
  detalle: string
  porQue: string
  fuentes: FuenteCitada[]
  estrategiaId: string
  disciplina: string
  paraFamilia: { resumen: string; loQueVimos: string; loQueVamosAProbar: string; comoAyudarEnCasa: string }
  tarea: {
    estrategiaId: string
    titulo: string
    momento: string
    proposito: string
    duracionMin: number
    materiales: string[]
    pasos: string[]
    diasPorSemana: number
    diasSemana: number[]
    terminosGlosario: string[]
    icono: 'movimiento' | 'imagenes' | 'rutina'
  }
  aula?: { titulo: string; descripcion: string; queObservar: string }
}

export interface AgenteAnalista {
  /** null: no hay estrategias activas o las fuentes elegidas no tienen registros. */
  proponer(entrada: EntradaAnalista): Promise<BorradorPropuesta | null>
}

// ---------- Agente Traductor ----------

export interface BorradorFamilia {
  resumen: string
  loQueVimos: string
  loQueVamosAProbar: string
  comoAyudarEnCasa: string
}

export interface EntradaTraductor {
  disciplina: string
  texto: BorradorFamilia
}

export interface AgenteTraductor {
  /** "Pedir otra versión": más breve y clara. La terapeuta la revisa antes de publicarla. */
  otraVersion(entrada: EntradaTraductor): Promise<BorradorFamilia>
}

/** "24/11" a partir de "AAAA-MM-DD…". */
export function fmtCorto(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
}

/** Primera oración de un texto. El punto de una inicial ("T. se calma") no la termina. */
export function primeraOracion(texto: string): string {
  const m = texto.match(/^.+?(?<!\b[A-ZÁÉÍÓÚÑ])[.!?](\s|$)/s)
  return (m ? m[0] : texto).trim()
}

export const analistaSimulado: AgenteAnalista = {
  async proponer(e) {
    const palabras = e.pregunta.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((p) => p.length > 4)
    const estrategia =
      e.estrategias.find((x) => palabras.some((p) => x.titulo.toLowerCase().includes(p))) ??
      e.estrategias.find((x) => x.disciplina === e.disciplinaTerapeuta) ??
      e.estrategias[0]
    if (!estrategia) return null

    // Solo cita registros reales del niño o niña y de las fuentes elegidas.
    const fuentes: FuenteCitada[] = []
    const sesion = e.registros.find((r) => r.tipo === 'sesion')
    if (e.tipos.includes('sesion') && sesion)
      fuentes.push({
        tipo: 'sesion',
        id: sesion.id,
        titulo: `Sesión ${sesion.disciplinaCorta ?? ''} · ${fmtCorto(sesion.fecha)}`.replace('  ', ' '),
        fragmento: primeraOracion(sesion.detalle).toLowerCase(),
      })
    if (e.tipos.includes('hogar') && e.hogar.length) {
      const ultimo = e.hogar[0]!
      fuentes.push({
        tipo: 'hogar',
        id: ultimo.id,
        titulo: `Registro del hogar · ${fmtCorto(ultimo.fecha)}`,
        fragmento: `Funcionó ${e.hogar.filter((r) => r.resultado === 'funciono').length} de ${e.hogar.length} días`,
      })
    }
    const aula = e.registros.find((r) => r.tipo === 'observacion_escolar')
    if (e.tipos.includes('escuela') && aula)
      fuentes.push({ tipo: 'escuela', id: aula.id, titulo: `Observación del aula · ${fmtCorto(aula.fecha)}`, fragmento: aula.detalle })
    const salud = e.registros.find((r) => r.tipo === 'indicacion_salud')
    if (e.tipos.includes('salud') && salud)
      fuentes.push({ tipo: 'salud', id: salud.id, titulo: `Indicación de salud · ${fmtCorto(salud.fecha)}`, fragmento: primeraOracion(salud.detalle) })
    if (!fuentes.length) return null

    const titulo = estrategia.titulo
    return {
      titulo: `${titulo} también en casa`,
      detalle: `Mantener "${titulo.toLowerCase()}" y sumarla a la rutina de la casa${e.hayDocente ? ' y del aula' : ''} durante dos semanas, revisando los registros.`,
      porQue: fuentes.map((f) => `${f.titulo}: ${f.fragmento.replace(/[.\s]+$/, '')}`).join('; ') + '.',
      fuentes,
      estrategiaId: estrategia.id,
      disciplina: estrategia.disciplina,
      paraFamilia: {
        resumen: `Vamos a probar en casa algo que funciona en las sesiones: ${titulo.toLowerCase()}.`,
        loQueVimos: `En las sesiones, ${e.nino.inicial} responde bien cuando hacemos esto: ${estrategia.descripcion.toLowerCase()}`,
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
      ...(e.hayDocente
        ? { aula: { titulo, descripcion: estrategia.descripcion, queObservar: 'Cuánto tiempo se mantiene en la actividad después de aplicar la estrategia.' } }
        : {}),
    }
  },
}

export const traductorSimulado: AgenteTraductor = {
  async otraVersion({ texto: t }) {
    return {
      resumen: t.resumen,
      loQueVimos: primeraOracion(t.loQueVimos),
      loQueVamosAProbar: primeraOracion(t.loQueVamosAProbar),
      comoAyudarEnCasa: primeraOracion(t.comoAyudarEnCasa),
    }
  },
}
