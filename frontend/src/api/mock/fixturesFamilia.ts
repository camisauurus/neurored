import { diaSemana, fmtCorto, sumarDias } from '@/lib/fechas'
import type {
  Capsula,
  Objetivo,
  PerfilLectura,
  RegistroHogar,
  Sesion,
  TareaHogar,
  TerminoGlosario,
  Traduccion,
} from '../types'

/**
 * Datos ficticios del ciclo terapia → hogar del caso N1 ("T."), armados en
 * relación con el día de hoy para que la demo siempre tenga una "tarea de hoy".
 * Historia (como en el Figma): el informe de la semana pasada se aprobó ayer,
 * hay una tarea pendiente hoy y la próxima sesión es mañana.
 */

const MARCELA = 'u-cuidadora-marcela'
const DANIELA = 'u-terapeuta-daniela'

export const glosario: TerminoGlosario[] = [
  {
    id: 'regulacion',
    termino: 'Regulación',
    corta: 'Calmar el cuerpo y las emociones para poder hacer una actividad.',
    explicacion: 'Es la capacidad de calmar el cuerpo y las emociones para poder hacer una actividad.',
    ejemplo: 'Cuando T. salta antes de la tarea y después logra sentarse tranquilo, se está regulando.',
  },
  {
    id: 'motricidad-fina',
    termino: 'Motricidad fina',
    corta: 'Movimientos pequeños de manos y dedos, como escribir o abotonar.',
    explicacion: 'Son los movimientos pequeños y precisos de las manos y los dedos, como escribir, recortar o abotonar.',
    ejemplo: 'Cuando T. recorta una figura siguiendo la línea, usa su motricidad fina.',
  },
  {
    id: 'anticipacion',
    termino: 'Anticipación',
    corta: 'Avisar antes lo que va a pasar, para que no sea una sorpresa.',
    explicacion: 'Es contar con tiempo lo que va a pasar, con palabras o imágenes, para que el cambio no sea una sorpresa.',
    ejemplo: 'Mostrarle a T. una imagen del colegio antes de salir de la casa.',
  },
  {
    id: 'propioceptivo',
    termino: 'Propioceptivo',
    corta: 'Lo que siente el cuerpo al moverse, empujar o saltar.',
    explicacion: 'Es la información que el cuerpo recibe de los músculos y las articulaciones al moverse, empujar o saltar.',
    ejemplo: 'Saltar, empujar la pared o cargar una mochila liviana dan información propioceptiva.',
  },
  {
    id: 'autorregulacion',
    termino: 'Autorregulación',
    corta: 'Lograr calmarse por sí mismo, cada vez con menos ayuda.',
    explicacion: 'Es cuando el niño o la niña logra calmar su cuerpo y sus emociones por sí mismo, cada vez con menos ayuda.',
  },
  {
    id: 'sedestacion',
    termino: 'Sedestación',
    corta: 'Estar sentado.',
    explicacion: 'Es la posición de estar sentado, por ejemplo en una silla frente a la mesa.',
  },
]

export const capsulas: Capsula[] = [
  {
    id: 'cap-movimiento',
    titulo: '¿Por qué el movimiento ayuda a concentrarse?',
    duracionMin: 3,
    disciplina: 'terapia_ocupacional',
    parrafos: [
      'Cuando el cuerpo se mueve, envía información que ayuda al cerebro a ordenarse. Por eso, un minuto de saltos antes de sentarse puede hacer más fácil quedarse quieto después.',
      'No se trata de cansarlo: basta con un movimiento corto y divertido.',
    ],
    icono: 'movimiento',
    revisadaPor: DANIELA,
    recomendada: true,
  },
  {
    id: 'cap-anticipar',
    titulo: 'Anticipar con imágenes',
    duracionMin: 4,
    disciplina: 'fonoaudiologia',
    parrafos: [
      'Muchos niños y niñas entienden mejor lo que ven que lo que escuchan. Una imagen de lo que viene ayuda a prepararse para el cambio.',
      'Puede usar fotos, dibujos simples o pictogramas. Muéstrelos unos minutos antes, no en el momento del cambio.',
    ],
    icono: 'imagenes',
    revisadaPor: DANIELA,
    recomendada: false,
  },
  {
    id: 'cap-rutinas',
    titulo: 'Rutinas que dan calma',
    duracionMin: 5,
    disciplina: 'psicologia',
    parrafos: [
      'Hacer las cosas en el mismo orden cada día da seguridad: el niño o la niña sabe qué viene después.',
      'Empiece con una sola rutina corta, por ejemplo la de la mañana, y manténgala igual durante varias semanas.',
    ],
    icono: 'rutina',
    revisadaPor: DANIELA,
    recomendada: false,
  },
]

export const perfilLecturaInicial: PerfilLectura = {
  nivel: 'basico',
  conEjemplos: true,
  pasoAPaso: true,
  conImagenes: false,
  minutosSemana: 15,
}

/** Datos del caso que dependen de la fecha de hoy. */
export function semillaFamilia(hoy: string) {
  const ayer = sumarDias(hoy, -1)

  const tareas: TareaHogar[] = [
    {
      id: 't-pausa',
      ninoId: 'n1',
      estrategiaId: 'e-pausas',
      titulo: 'Pausa de movimiento',
      momento: 'antes de las tareas',
      proposito: 'El movimiento le ayuda a ordenar su cuerpo y prestar atención.',
      duracionMin: 1,
      materiales: [],
      pasos: [
        'Antes de sentarse a hacer tareas, invite a T. a saltar 10 veces o caminar como un animal.',
        'Luego se sientan juntos a comenzar la tarea.',
      ],
      diasPorSemana: 3,
      diasSemana: [0, 1, 2, 3, 4, 5, 6],
      terminosGlosario: ['regulacion'],
      icono: 'movimiento',
      aprobadaPor: DANIELA,
      aprobadaEn: ayer,
      activa: true,
    },
    {
      id: 't-anticipar',
      ninoId: 'n1',
      estrategiaId: 'e-anticipacion',
      titulo: 'Anticipar con imágenes',
      momento: 'antes de salir',
      proposito: 'Saber lo que viene le ayuda a salir de la casa con más calma.',
      duracionMin: 5,
      materiales: ['Imágenes o fotos del lugar al que van'],
      pasos: [
        'Cinco minutos antes de salir, muestre a T. una imagen del lugar al que van.',
        'Cuéntele en una frase corta qué van a hacer allá.',
      ],
      diasPorSemana: 2,
      diasSemana: [diaSemana(sumarDias(hoy, -2)), diaSemana(sumarDias(hoy, 2))],
      terminosGlosario: ['anticipacion'],
      icono: 'imagenes',
      aprobadaPor: DANIELA,
      aprobadaEn: sumarDias(hoy, -9),
      activa: true,
    },
    {
      id: 't-rutina',
      ninoId: 'n1',
      estrategiaId: 'e-rutina',
      titulo: 'Rutina visual de la mañana',
      momento: 'al despertar',
      proposito: 'Ver los pasos de la mañana le da seguridad y le ayuda a hacerlos solo.',
      duracionMin: 10,
      materiales: ['Tarjetas con los pasos de la mañana'],
      pasos: ['Pegue las tarjetas en orden cerca de la cama.', 'Cada mañana, revisen juntos qué paso viene.'],
      diasPorSemana: 3,
      diasSemana: [1, 3, 5],
      terminosGlosario: [],
      icono: 'rutina',
      aprobadaPor: DANIELA,
      aprobadaEn: sumarDias(hoy, -20),
      activa: false,
    },
  ]

  const registro = (id: string, tareaId: string, dias: number, resultado: RegistroHogar['resultado'], observacion?: string): RegistroHogar => ({
    id,
    tareaId,
    ninoId: 'n1',
    autorId: MARCELA,
    fecha: sumarDias(hoy, dias),
    resultado,
    observacion,
    creadoEn: `${sumarDias(hoy, dias)}T20:15`,
    vistoPorTerapeuta: dias < -6,
  })

  const registros: RegistroHogar[] = [
    registro('r1', 't-anticipar', -2, 'funciono', 'Le mostré la foto del colegio y salió sin llorar.'),
    registro('r2', 't-pausa', -3, 'no_pude', 'Llegamos tarde y no alcanzamos.'),
    registro('r3', 't-rutina', -10, 'funciono'),
    registro('r4', 't-rutina', -12, 'no_funciono'),
    registro('r5', 't-rutina', -14, 'funciono'),
  ]

  const informes: Traduccion[] = [
    {
      id: 'inf-to-1',
      ninoId: 'n1',
      disciplina: 'terapia_ocupacional',
      periodoDesde: sumarDias(hoy, -8),
      periodoHasta: sumarDias(hoy, -4),
      titulo: 'Lo que trabajamos esta semana',
      resumen:
        'En terapia ocupacional practicamos pausas de movimiento: un minuto de moverse antes de sentarse ayuda a que su cuerpo se calme.',
      loQueVimos:
        'T. se calma mejor cuando se mueve un minuto antes de sentarse a hacer cosas con las manos, como escribir o recortar.',
      loQueVamosAProbar: 'Hacer esa pausa también en la mañana, antes de las tareas del colegio.',
      comoAyudarEnCasa: 'Un minuto de saltos o caminar como animal antes de sentarse. Ya está en sus tareas.',
      textoOriginal:
        'Se observa mejora en la [[autorregulación|autorregulacion]] sensorial cuando se implementan pausas [[propioceptivas|propioceptivo]] previas a actividades de [[motricidad fina|motricidad-fina]] en [[sedestación|sedestacion]]. Se sugiere generalizar al contexto escolar matutino.',
      terminosGlosario: ['regulacion', 'motricidad-fina'],
      tareaId: 't-pausa',
      comparacion: [
        { original: 'Autorregulación sensorial', claro: 'se calma' },
        { original: 'Pausas propioceptivas', claro: 'se mueve un minuto' },
        { original: 'Sedestación', claro: 'sentarse' },
      ],
      fuentes: [`Sesión TO ${fmtCorto(sumarDias(hoy, -8))}`, `Registro hogar ${fmtCorto(sumarDias(hoy, -6))}`],
      version: 1,
      nivel: 'basico',
      estado: 'aprobada',
      creadaEn: sumarDias(hoy, -3),
      aprobadaPor: DANIELA,
      aprobadaEn: ayer,
      leidaPorFamilia: false,
    },
  ]

  const objetivos: Objetivo[] = [
    {
      id: 'o1',
      ninoId: 'n1',
      titulo: 'Sentarse a hacer tareas 10 minutos',
      metaDias: 5,
      diasLogrados: 3,
      gas: 1,
      revision: sumarDias(hoy, 12),
    },
  ]

  const sesiones: Sesion[] = [
    { id: 's-prox', ninoId: 'n1', terapeutaId: DANIELA, disciplina: 'terapia_ocupacional', inicio: `${sumarDias(hoy, 1)}T10:00` },
  ]

  return { tareas, registros, informes, objetivos, sesiones }
}
