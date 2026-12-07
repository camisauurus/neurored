import type pg from 'pg'
import { hoyLocal } from '../src/modulos/auth/usuarios.ts'
import { sumarDias } from './semilla-terapeuta.ts'

/**
 * Familias ficticias para los indicadores de administración (F01–F03): 12 meses de sesiones,
 * tareas, registros del hogar y encuestas, repartidas entre el resto del equipo (nunca Daniela ni
 * Paula, que las pruebas usan con pacientes conocidos). Psicopedagogía y neurociencias quedan con menos de 5
 * familias, así que se ven sumadas en "Otras". Los valores salen de un generador con semilla fija:
 * cada `db:reset` produce las mismas cifras. Ningún dato es real.
 */

const GRUPOS: [terapeuta: string, cantidad: number][] = [
  ['terapeuta-valentina', 15],
  ['terapeuta-tomas', 12],
  ['terapeuta-javier', 7],
  ['terapeuta-sofia', 3],
  ['terapeuta-ignacio', 2],
]

const ESTRATEGIA: Record<string, [titulo: string, tarea: string]> = {
  terapia_ocupacional: ['Pausas de movimiento', 'Saltos antes de sentarse'],
  fonoaudiologia: ['Anticipar con imágenes', 'Leer juntos la agenda del día'],
  psicologia: ['Rutina para calmarse', 'Respirar como globo'],
  psicopedagogia: ['Apoyo visual para las tareas', 'Lista de pasos de la tarea'],
  neurociencias: ['Ritmo y atención', 'Juego de palmas con ritmo'],
}

/** Generador con semilla (mulberry32): mismas cifras en cada reinicio. */
function generador(semilla: number) {
  let a = semilla
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const TS = (p: string) => `(${p}::timestamp AT TIME ZONE 'America/Santiago')`

export async function sembrarImpacto(
  c: pg.Client,
  fundacion: string,
  claveHash: string,
  usuarios: Record<string, string>,
  hoy = hoyLocal(),
): Promise<number> {
  const azar = generador(20261207)
  const entre = (min: number, max: number) => min + Math.floor(azar() * (max - min + 1))
  let n = 0

  for (const [clave, cantidad] of GRUPOS) {
    const terapeuta = usuarios[clave]!
    const disciplina = (await c.query<{ d: string }>('SELECT disciplina::text AS d FROM usuario WHERE id = $1', [terapeuta])).rows[0]!.d
    const [tituloEstrategia, tituloTarea] = ESTRATEGIA[disciplina]!

    for (let i = 0; i < cantidad; i++) {
      n++
      const num = String(n).padStart(3, '0')
      const inicio = sumarDias(hoy, -entre(20, 360))
      // Una de cada cinco familias terminó su proceso (alta) hace un tiempo.
      const altaPosible = azar() < 0.2 ? sumarDias(inicio, entre(60, 150)) : null
      const fin = altaPosible && altaPosible < sumarDias(hoy, -10) ? altaPosible : hoy

      const cuidador = (
        await c.query<{ id: string }>(
          `INSERT INTO usuario (fundacion_id, rol, email, clave_hash, nombre, nombre_corto, iniciales, requiere_2_pasos)
           VALUES ($1, 'cuidador', $2, $3, $4, $4, 'FF', false) RETURNING id`,
          [fundacion, `familia-${num}@neurored.test`, claveHash, `Familia ficticia ${num}`],
        )
      ).rows[0]!.id
      const nino = (
        await c.query<{ id: string }>(
          `INSERT INTO nino (fundacion_id, codigo, inicial, edad, equipo) VALUES ($1, $2, $3, $4, ARRAY[$5]::disciplina[]) RETURNING id`,
          [fundacion, `NR-2${num}`, `${'ABCDEFGHIJKLMNOPRSTV'[n % 20]}.`, entre(4, 12), disciplina],
        )
      ).rows[0]!.id
      const plan = (
        await c.query<{ id: string }>(`INSERT INTO plan_terapeutico (nino_id, creado_en) VALUES ($1, ${TS('$2')}) RETURNING id`, [nino, `${inicio} 09:00`])
      ).rows[0]!.id

      await c.query(
        `INSERT INTO vinculo (usuario_id, nino_id, parentesco, es_representante) VALUES ($1, $3, 'Madre o padre', true), ($2, $3, NULL, false)`,
        [cuidador, terapeuta, nino],
      )
      await c.query(
        `INSERT INTO consentimiento (nino_id, actor, usuario_id, alcance, otorgado_en, otorgado_por)
         VALUES ($1, 'terapeuta', $2, 'Ve el plan completo, los registros de la casa y los informes del equipo.', ${TS('$3')}, $4)`,
        [nino, terapeuta, `${inicio} 09:00`, cuidador],
      )
      // Siete de cada diez planes se coordinan con la escuela.
      if (azar() < 0.7) {
        await c.query(
          `INSERT INTO consentimiento (nino_id, actor, especialidad, alcance, vigente_hasta, otorgado_en, otorgado_por)
           VALUES ($1, 'escuela', 'Docente PIE', 'Ve solo las estrategias para el aula. Nunca ve diagnósticos ni medicación.', '2027-06-30', ${TS('$2')}, $3)`,
          [nino, `${sumarDias(inicio, 14)} 09:00`, cuidador],
        )
      }

      const estrategia = (
        await c.query<{ id: string }>(
          `INSERT INTO estrategia (plan_id, disciplina, titulo, descripcion, creada_en) VALUES ($1, $2, $3, $4, ${TS('$5')}) RETURNING id`,
          [plan, disciplina, tituloEstrategia, 'Estrategia ficticia para los indicadores de demostración.', `${inicio} 10:00`],
        )
      ).rows[0]!.id
      // GAS: la mayoría logra lo esperado (0) o más; algunos aún no (−1, −2).
      const gas = [-2, -1, -1, 0, 0, 0, 1, 1, 2][entre(0, 8)]!
      await c.query('INSERT INTO objetivo (plan_id, titulo, meta_dias, dias_logrados, gas) VALUES ($1, $2, 3, $3, $4)', [
        plan, 'Objetivo ficticio de demostración', entre(0, 3), gas,
      ])
      const tarea = (
        await c.query<{ id: string }>(
          `INSERT INTO tarea_hogar (estrategia_id, titulo, momento, proposito, duracion_min, dias_por_semana, dias_semana, icono,
             aprobada_por, aprobada_en, activa)
           VALUES ($1, $2, 'en la tarde', 'Tarea ficticia de demostración.', 5, 3, '{1,3,5}', 'movimiento', $3, ${TS('$4')}, $5) RETURNING id`,
          [estrategia, tituloTarea, terapeuta, `${inicio} 11:00`, fin === hoy],
        )
      ).rows[0]!.id

      // Registros del hogar (lunes, miércoles y viernes): la constancia sube con las semanas.
      const base = entre(25, 45)
      await c.query(
        `INSERT INTO registro_hogar (tarea_id, autor_id, fecha, resultado, visto_por_terapeuta)
         SELECT $1::uuid, $2, d::date,
           (ARRAY['funciono','funciono','funciono','no_funciono','no_pude']::resultado_tarea[])[1 + abs(hashtext($1::uuid::text || d::text || 'r')) % 5],
           true
         FROM generate_series($3::date, $4::date, interval '1 day') d
         WHERE extract(isodow FROM d) IN (1, 3, 5)
           AND abs(hashtext($1::uuid::text || d::text)) % 100 < least(85, $5 + 45 * (d::date - $3::date) / 180)`,
        [tarea, cuidador, sumarDias(inicio, 1), fin, base],
      )
      // Una sesión por semana.
      await c.query(
        `INSERT INTO sesion (plan_id, terapeuta_id, disciplina, inicio)
         SELECT $1, $2, $3, (d::date + time '10:00') AT TIME ZONE 'America/Santiago'
         FROM generate_series($4::date, $5::date, interval '7 days') d`,
        [plan, terapeuta, disciplina, inicio, fin],
      )
      // Encuesta mensual: la comprensión sube y la carga baja de a poco.
      const comp0 = entre(1, 3)
      const carga0 = entre(3, 4)
      await c.query(
        `INSERT INTO encuesta_familia (nino_id, autor_id, comprension, carga, respondida_en)
         SELECT $1, $2, least(5, $3 + k / 4), greatest(1, $4 - k / 8), ($5::date + k * 30 + time '20:00') AT TIME ZONE 'America/Santiago'
         FROM generate_series(0, ($6::date - $5::date) / 30) k`,
        [nino, cuidador, comp0, carga0, inicio, fin],
      )
    }
  }
  return n
}
