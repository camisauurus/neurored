import pg from 'pg'

/**
 * Datos ficticios de volumen para las pruebas de carga y de consultas (Informe 3, 5.2.4 y 5.4.3).
 * Se agrega sobre la semilla normal: `casos` niños o niñas ficticios ("NR-V001"…), todos vinculados
 * a la terapeuta de demostración (Daniela) con consentimiento vigente, cada uno con su plan,
 * 3 estrategias, `sesionesPorCaso` registros de sesión y `propuestasPorCaso` propuestas, de las que
 * las 2 más recientes quedan pendientes y el resto ya decididas (aprobadas), como en el uso real.
 * Así la terapeuta queda con más de 200 casos y miles de filas que la seguridad por filas debe
 * filtrar en cada consulta. Nunca en producción: no hay datos reales.
 */
export interface Volumen {
  casos: number
  sesiones: number
  propuestas: number
}

export async function sembrarVolumen(
  url: string,
  terapeutaId: string,
  o: { casos?: number; sesionesPorCaso?: number; propuestasPorCaso?: number } = {},
): Promise<Volumen> {
  if (process.env.PRODUCCION === 'true' || process.env.NODE_ENV === 'production') {
    throw new Error('Los datos de volumen no se cargan en producción.')
  }
  const casos = o.casos ?? 200
  const sesiones = o.sesionesPorCaso ?? 10
  const propuestas = o.propuestasPorCaso ?? 19
  const c = new pg.Client({ connectionString: url })
  await c.connect()
  try {
    await c.query('BEGIN')
    // Una propuesta de la semilla sirve de molde para los textos para la familia y la tarea.
    const molde = await c.query<{ para_familia: unknown; tarea: unknown }>('SELECT para_familia, tarea FROM propuesta ORDER BY creada_en LIMIT 1')
    if (!molde.rowCount) throw new Error('Primero hay que cargar la semilla normal (npm run db:seed).')

    await c.query(
      `CREATE TEMP TABLE vol ON COMMIT DROP AS
       SELECT i, gen_random_uuid() AS nino, gen_random_uuid() AS plan FROM generate_series(1, $1::int) i`,
      [casos],
    )
    await c.query(
      `INSERT INTO nino (id, fundacion_id, codigo, inicial, edad, equipo)
       SELECT v.nino, (SELECT fundacion_id FROM usuario WHERE id = $1), 'NR-V' || lpad(v.i::text, 3, '0'),
              chr(65 + v.i % 26) || '.', 3 + v.i % 12, ARRAY['terapia_ocupacional']::disciplina[]
       FROM vol v`,
      [terapeutaId],
    )
    await c.query('INSERT INTO vinculo (usuario_id, nino_id) SELECT $1, nino FROM vol', [terapeutaId])
    await c.query(
      `INSERT INTO consentimiento (nino_id, actor, usuario_id, alcance, otorgado_en, otorgado_por)
       SELECT nino, 'terapeuta', $1, 'Plan terapéutico (datos de volumen)', now(), $1 FROM vol`,
      [terapeutaId],
    )
    await c.query('INSERT INTO plan_terapeutico (id, nino_id) SELECT plan, nino FROM vol')
    await c.query(
      `INSERT INTO estrategia (plan_id, disciplina, titulo, descripcion)
       SELECT v.plan, 'terapia_ocupacional', t.titulo, t.descripcion FROM vol v
       CROSS JOIN (VALUES ('Pausas de movimiento', 'Un minuto de saltos antes de sentarse.'),
                          ('Anticipación con calendario visual', 'Mostrar el cambio de actividad con apoyo visual.'),
                          ('Rincón de calma', 'Un lugar con poca estimulación para regularse.')) t(titulo, descripcion)`,
    )
    await c.query(
      `INSERT INTO registro (plan_id, tipo, autor_id, disciplina, fecha, titulo, detalle)
       SELECT v.plan, 'sesion', $1, 'terapia_ocupacional', now() - make_interval(days => s * 3),
              'Sesión de terapia ocupacional',
              (ARRAY['Mejor regulación con pausas propioceptivas. Se mantuvo 10 minutos.',
                     'Le costó esperar su turno; respondió bien al calendario visual.',
                     'Buena tolerancia a texturas nuevas en la actividad de juego.',
                     'Usó el rincón de calma por iniciativa propia tras el recreo.'])[1 + s % 4]
       FROM vol v CROSS JOIN generate_series(1, $2::int) s`,
      [terapeutaId, sesiones],
    )
    await c.query(
      `INSERT INTO propuesta (plan_id, estrategia_id, disciplina, pregunta, titulo, detalle, por_que, fuentes, para_familia, tarea, creada_en,
         estado, decidida_por, decidida_en)
       SELECT v.plan, e.id, 'terapia_ocupacional', '¿Cómo llevar la pausa de movimiento a la casa?',
              'Pausa de movimiento en casa ' || s, 'Una pausa de un minuto antes de las tareas.',
              'La sesión muestra mejor regulación con pausas.',
              jsonb_build_array(jsonb_build_object('tipo', 'sesion', 'id', r.id, 'titulo', r.titulo, 'fragmento', left(r.detalle, 60))),
              $1::jsonb, $2::jsonb, now() - make_interval(hours => s),
              CASE WHEN s <= 2 THEN 'pendiente' ELSE 'aprobada' END::estado_revision,
              CASE WHEN s <= 2 THEN NULL ELSE $4::uuid END,
              CASE WHEN s <= 2 THEN NULL ELSE now() - make_interval(hours => s - 1) END
       FROM vol v
       CROSS JOIN generate_series(1, $3::int) s
       JOIN LATERAL (SELECT id FROM estrategia WHERE plan_id = v.plan ORDER BY titulo LIMIT 1) e ON true
       JOIN LATERAL (SELECT id, titulo, detalle FROM registro WHERE plan_id = v.plan ORDER BY fecha DESC LIMIT 1) r ON true`,
      [JSON.stringify(molde.rows[0]!.para_familia), molde.rows[0]!.tarea === null ? null : JSON.stringify(molde.rows[0]!.tarea), propuestas, terapeutaId],
    )
    await c.query('COMMIT')
    await c.query('ANALYZE')
    const n = async (sql: string) => Number((await c.query<{ n: string }>(sql)).rows[0]!.n)
    return {
      casos: await n('SELECT count(*) AS n FROM plan_terapeutico'),
      sesiones: await n("SELECT count(*) AS n FROM registro WHERE tipo = 'sesion'"),
      propuestas: await n('SELECT count(*) AS n FROM propuesta'),
    }
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    await c.end()
  }
}
