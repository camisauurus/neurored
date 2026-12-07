import type pg from 'pg'
import { hoyLocal } from '../src/modulos/auth/usuarios.ts'
import { sumarDias } from './semilla-terapeuta.ts'

/**
 * Datos ficticios del lado de la familia (subconjunto de `frontend/src/api/mock/fixturesFamilia.ts`):
 * glosario, cápsulas, el informe de la semana ya aprobado, la próxima sesión y el perfil de lectura.
 * Se apoya en lo que sembró la terapeuta (estrategias y la tarea "t-pausa"). Ningún dato es real.
 */

const TS = `($1::timestamp AT TIME ZONE 'America/Santiago')`

const GLOSARIO = [
  ['regulacion', 'Regulación', 'Calmar el cuerpo y las emociones para poder hacer una actividad.',
    'Es la capacidad de calmar el cuerpo y las emociones para poder hacer una actividad.',
    'Cuando T. salta antes de la tarea y después logra sentarse tranquilo, se está regulando.'],
  ['motricidad-fina', 'Motricidad fina', 'Movimientos pequeños de manos y dedos, como escribir o abotonar.',
    'Son los movimientos pequeños y precisos de las manos y los dedos, como escribir, recortar o abotonar.',
    'Cuando T. recorta una figura siguiendo la línea, usa su motricidad fina.'],
  ['anticipacion', 'Anticipación', 'Avisar antes lo que va a pasar, para que no sea una sorpresa.',
    'Es contar con tiempo lo que va a pasar, con palabras o imágenes, para que el cambio no sea una sorpresa.',
    'Mostrarle a T. una imagen del colegio antes de salir de la casa.'],
  ['propioceptivo', 'Propioceptivo', 'Lo que siente el cuerpo al moverse, empujar o saltar.',
    'Es la información que el cuerpo recibe de los músculos y las articulaciones al moverse, empujar o saltar.',
    'Saltar, empujar la pared o cargar una mochila liviana dan información propioceptiva.'],
  ['autorregulacion', 'Autorregulación', 'Lograr calmarse por sí mismo, cada vez con menos ayuda.',
    'Es cuando el niño o la niña logra calmar su cuerpo y sus emociones por sí mismo, cada vez con menos ayuda.', null],
  ['sedestacion', 'Sedestación', 'Estar sentado.', 'Es la posición de estar sentado, por ejemplo en una silla frente a la mesa.', null],
] as const

const CAPSULAS = [
  ['cap-movimiento', '¿Por qué el movimiento ayuda a concentrarse?', 3, 'terapia_ocupacional', 'movimiento', true, [
    'Cuando el cuerpo se mueve, envía información que ayuda al cerebro a ordenarse. Por eso, un minuto de saltos antes de sentarse puede hacer más fácil quedarse quieto después.',
    'No se trata de cansarlo: basta con un movimiento corto y divertido.',
  ]],
  ['cap-anticipar', 'Anticipar con imágenes', 4, 'fonoaudiologia', 'imagenes', false, [
    'Muchos niños y niñas entienden mejor lo que ven que lo que escuchan. Una imagen de lo que viene ayuda a prepararse para el cambio.',
    'Puede usar fotos, dibujos simples o pictogramas. Muéstrelos unos minutos antes, no en el momento del cambio.',
  ]],
  ['cap-rutinas', 'Rutinas que dan calma', 5, 'psicologia', 'rutina', false, [
    'Hacer las cosas en el mismo orden cada día da seguridad: el niño o la niña sabe qué viene después.',
    'Empiece con una sola rutina corta, por ejemplo la de la mañana, y manténgala igual durante varias semanas.',
  ]],
] as const

/** Día de la semana (0 = domingo) de una fecha "AAAA-MM-DD". */
const diaSemana = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay()

export async function sembrarFamilia(
  c: pg.Client,
  usuarios: Record<string, string>,
  ninos: Record<string, string>,
  terapeuta: Record<string, string>,
  hoy = hoyLocal(),
): Promise<Record<string, string>> {
  const daniela = usuarios['terapeuta-daniela']!
  const marcela = usuarios['cuidadora-marcela']!
  const plan = (await c.query<{ id: string }>('SELECT id FROM plan_terapeutico WHERE nino_id = $1', [ninos.n1])).rows[0]!.id
  const ids: Record<string, string> = {}

  for (const [id, termino, corta, explicacion, ejemplo] of GLOSARIO) {
    await c.query('INSERT INTO termino_glosario (id, termino, corta, explicacion, ejemplo) VALUES ($1,$2,$3,$4,$5)', [id, termino, corta, explicacion, ejemplo])
  }
  for (const [i, [id, titulo, min, disciplina, icono, recomendada, parrafos]] of CAPSULAS.entries()) {
    await c.query(
      'INSERT INTO capsula (id, titulo, duracion_min, disciplina, parrafos, icono, revisada_por, recomendada, orden) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [id, titulo, min, disciplina, parrafos, icono, daniela, recomendada, i],
    )
  }

  // Para que la demo siempre tenga una "tarea de hoy", la pausa toca también el día de hoy.
  await c.query(
    `UPDATE tarea_hogar SET dias_semana = (SELECT array_agg(DISTINCT d ORDER BY d) FROM unnest(dias_semana || $2::smallint) d)
     WHERE id = $1`,
    [terapeuta['t-pausa'], diaSemana(hoy)],
  )

  // Una tarea que ya terminó (B09, "anteriores").
  ids['t-rutina'] = (
    await c.query<{ id: string }>(
      `INSERT INTO tarea_hogar (estrategia_id, titulo, momento, proposito, duracion_min, materiales, pasos, dias_por_semana,
         dias_semana, terminos_glosario, icono, aprobada_por, aprobada_en, activa)
       VALUES ($1,$2,$3,$4,10,$5,$6,3,'{1,3,5}','{}','rutina',$7, ${TS.replace('$1', '$8')}, false) RETURNING id`,
      [terapeuta['e-rutina'], 'Rutina visual de la mañana', 'al despertar', 'Ver los pasos de la mañana le da seguridad y le ayuda a hacerlos solo.',
        ['Tarjetas con los pasos de la mañana'], ['Pegue las tarjetas en orden cerca de la cama.', 'Cada mañana, revisen juntos qué paso viene.'],
        daniela, `${sumarDias(hoy, -40)} 16:00`],
    )
  ).rows[0]!.id

  // El informe de la semana pasada, aprobado ayer, del que nació la pausa de movimiento.
  ids['inf-to-1'] = (
    await c.query<{ id: string }>(
      `INSERT INTO traduccion (plan_id, disciplina, periodo_desde, periodo_hasta, titulo, resumen, lo_que_vimos, lo_que_vamos_a_probar,
         como_ayudar_en_casa, texto_original, terminos_glosario, comparacion, fuentes, tarea_id, estado, creada_en, aprobada_por, aprobada_en)
       VALUES ($2,'terapia_ocupacional',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'aprobada', ${TS}, $15, ${TS} + interval '1 day')
       RETURNING id`,
      [
        `${sumarDias(hoy, -2)} 17:00`,
        plan,
        sumarDias(hoy, -8),
        sumarDias(hoy, -4),
        'Lo que trabajamos esta semana',
        'En terapia ocupacional practicamos pausas de movimiento: un minuto de moverse antes de sentarse ayuda a que su cuerpo se calme.',
        'T. se calma mejor cuando se mueve un minuto antes de sentarse a hacer cosas con las manos, como escribir o recortar.',
        'Hacer esa pausa también en la mañana, antes de las tareas del colegio.',
        'Un minuto de saltos o caminar como animal antes de sentarse. Ya está en sus tareas.',
        'Se observa mejora en la [[autorregulación|autorregulacion]] sensorial cuando se implementan pausas [[propioceptivas|propioceptivo]] previas a actividades de [[motricidad fina|motricidad-fina]] en [[sedestación|sedestacion]]. Se sugiere generalizar al contexto escolar matutino.',
        ['regulacion', 'motricidad-fina'],
        JSON.stringify([
          { original: 'Autorregulación sensorial', claro: 'se calma' },
          { original: 'Pausas propioceptivas', claro: 'se mueve un minuto' },
          { original: 'Sedestación', claro: 'sentarse' },
        ]),
        ['Sesión TO', 'Registro hogar'],
        terapeuta['t-pausa'],
        daniela,
      ],
    )
  ).rows[0]!.id

  // Próxima sesión: mañana a las 10:00 con la terapeuta ocupacional.
  await c.query(
    `INSERT INTO sesion (plan_id, terapeuta_id, disciplina, inicio) VALUES ($2, $3, 'terapia_ocupacional', ${TS})`,
    [`${sumarDias(hoy, 1)} 10:00`, plan, daniela],
  )

  await c.query('INSERT INTO perfil_lectura (usuario_id) VALUES ($1)', [marcela])
  return ids
}
