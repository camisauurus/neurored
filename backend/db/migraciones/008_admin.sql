-- NeuroRed · Administración de la fundación (F01–F07) y enlaces de un solo uso para la contraseña.
--
-- Administración nunca ve datos clínicos individuales (002): sus políticas no le dejan leer niños,
-- planes ni registros. Lo que necesita son cifras agregadas y la gestión de las cuentas del equipo,
-- y eso lo entregan las funciones de abajo, que solo responden a un usuario admin activo y solo con
-- totales. Ningún grupo de menos de 5 familias muestra sus cifras (F02): se suma en "otras".

-- ---------- Encuesta breve de la familia ----------

-- Cada cierto tiempo la familia responde dos preguntas (1 a 5): cuánto entiende el proceso de su hijo
-- o hija y cuánta carga le significa el cuidado. Alimenta los indicadores de comprensión y carga.
CREATE TABLE encuesta_familia (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nino_id       uuid NOT NULL REFERENCES nino(id) ON DELETE RESTRICT,
  autor_id      uuid NOT NULL REFERENCES usuario(id) ON DELETE RESTRICT,
  comprension   smallint NOT NULL CHECK (comprension BETWEEN 1 AND 5),
  carga         smallint NOT NULL CHECK (carga BETWEEN 1 AND 5),
  respondida_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX encuesta_familia_nino ON encuesta_familia (nino_id, respondida_en);

ALTER TABLE encuesta_familia ENABLE ROW LEVEL SECURITY;
-- La familia responde y ve solo sus respuestas; el resto solo las ve sumadas (nr_impacto).
CREATE POLICY encuesta_familia_propia ON encuesta_familia
  USING (autor_id = nr_usuario())
  WITH CHECK (autor_id = nr_usuario() AND nr_rol() = 'cuidador' AND nr_puede_ver_nino(nino_id));
GRANT SELECT, INSERT ON encuesta_familia TO neurored_app;

-- ---------- Enlaces de un solo uso: recuperar la contraseña o crearla al recibir la cuenta ----------

-- Solo se guarda el hash del token: el enlace existe únicamente en el correo.
CREATE TABLE token_cuenta (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id  uuid NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  tipo        text NOT NULL CHECK (tipo IN ('recuperacion', 'invitacion')),
  token_hash  text NOT NULL UNIQUE,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  expira_en   timestamptz NOT NULL,
  usado_en    timestamptz
);
CREATE INDEX token_cuenta_usuario ON token_cuenta (usuario_id, creado_en DESC);
-- Como sesion_auth e intento_login: se usa antes de identificar a nadie (comoSistema), sin datos clínicos.
GRANT SELECT, INSERT, UPDATE ON token_cuenta TO neurored_app;

-- ---------- Funciones solo para administración ----------

-- Fundación del admin en sesión; error si quien pregunta no es admin activo.
CREATE FUNCTION nr_fundacion_admin() RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE f uuid;
BEGIN
  SELECT u.fundacion_id INTO f FROM usuario u WHERE u.id = nr_usuario() AND u.activo AND u.rol = 'admin';
  IF f IS NULL THEN
    RAISE EXCEPTION 'solo administración' USING ERRCODE = '42501';
  END IF;
  RETURN f;
END $$;

-- F04: cuántos niños y niñas tiene a cargo cada terapeuta (solo la cifra).
CREATE FUNCTION nr_equipo_a_cargo() RETURNS TABLE (terapeuta_id uuid, ninos integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id, count(DISTINCT c.nino_id)::integer
  FROM usuario t
  LEFT JOIN vinculo v ON v.usuario_id = t.id AND v.vigente
  LEFT JOIN consentimiento c ON c.nino_id = v.nino_id AND c.usuario_id = t.id AND c.actor = 'terapeuta'
    AND c.otorgado_en IS NOT NULL AND c.revocado_en IS NULL AND (c.vigente_hasta IS NULL OR c.vigente_hasta >= current_date)
  WHERE t.rol = 'terapeuta' AND t.fundacion_id = nr_fundacion_admin()
  GROUP BY t.id
$$;

-- F01–F03: indicadores del periodo [p_desde, p_hasta] (fechas de Chile), por la disciplina de la
-- terapeuta responsable de cada niño o niña. Devuelve una fila 'total', una por disciplina con 5 o
-- más familias y, si las hay, una fila 'otras' que suma las disciplinas más chicas. Una fila de
-- menos de 5 familias trae solo la cantidad, sin indicadores.
--   familias:     niños y niñas con una sesión o un registro del hogar en el periodo.
--   tareas_pct:   días con resultado registrado / días que pedían las tareas (dias_por_semana).
--   comprension:  cambio promedio en comprensión (última encuesta hasta p_hasta − la primera).
--   gas_pct:      objetivos evaluados con GAS ≥ 0 (logrado o mejor que lo esperado).
--   carga_delta:  cambio promedio en la carga del cuidado (positivo = aumentó).
--   planes_coordinados_pct: con un permiso de escuela o salud vigente en el periodo.
CREATE FUNCTION nr_impacto(p_desde date, p_hasta date)
RETURNS TABLE (
  grupo text,
  disciplinas text[],
  familias integer,
  tareas_pct integer,
  comprension numeric,
  gas_pct integer,
  carga_delta numeric,
  planes_coordinados_pct integer
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH fundacion AS (SELECT nr_fundacion_admin() AS id),
  responsable AS (
    SELECT DISTINCT ON (n.id) n.id AS nino_id, p.id AS plan_id, t.disciplina::text AS disciplina
    FROM nino n
    JOIN fundacion f ON f.id = n.fundacion_id
    JOIN plan_terapeutico p ON p.nino_id = n.id
    JOIN vinculo v ON v.nino_id = n.id
    JOIN usuario t ON t.id = v.usuario_id AND t.rol = 'terapeuta'
    JOIN consentimiento c ON c.nino_id = n.id AND c.usuario_id = t.id AND c.actor = 'terapeuta'
      AND c.otorgado_en IS NOT NULL AND c.revocado_en IS NULL
    ORDER BY n.id, c.otorgado_en, t.nombre
  ),
  atendidos AS (
    SELECT r.* FROM responsable r
    WHERE EXISTS (SELECT 1 FROM sesion s WHERE s.plan_id = r.plan_id
                    AND (s.inicio AT TIME ZONE 'America/Santiago')::date BETWEEN p_desde AND p_hasta)
       OR EXISTS (SELECT 1 FROM registro_hogar rh JOIN tarea_hogar th ON th.id = rh.tarea_id JOIN estrategia e ON e.id = th.estrategia_id
                  WHERE e.plan_id = r.plan_id AND rh.fecha BETWEEN p_desde AND p_hasta)
  ),
  por_tarea AS (
    -- Ventana de cada tarea dentro del periodo: desde su aprobación hasta hoy si sigue activa, o
    -- hasta su último registro si terminó (4 semanas si nunca se registró).
    SELECT a.nino_id, th.id AS tarea_id, th.dias_por_semana,
      greatest(p_desde, (th.aprobada_en AT TIME ZONE 'America/Santiago')::date) AS ini,
      least(p_hasta, CASE WHEN th.activa THEN p_hasta
                          ELSE coalesce((SELECT max(x.fecha) FROM registro_hogar x WHERE x.tarea_id = th.id),
                                        (th.aprobada_en AT TIME ZONE 'America/Santiago')::date + 27) END) AS fin
    FROM atendidos a
    JOIN estrategia e ON e.plan_id = a.plan_id
    JOIN tarea_hogar th ON th.estrategia_id = e.id
  ),
  tareas AS (
    SELECT pt.nino_id,
      sum(CASE WHEN pt.fin >= pt.ini THEN (pt.fin - pt.ini + 1) * pt.dias_por_semana / 7.0 ELSE 0 END) AS esperados,
      sum(CASE WHEN pt.fin >= pt.ini
               THEN (SELECT count(*) FROM registro_hogar x WHERE x.tarea_id = pt.tarea_id AND x.fecha BETWEEN pt.ini AND pt.fin)
               ELSE 0 END) AS registrados
    FROM por_tarea pt
    GROUP BY pt.nino_id
  ),
  gas AS (
    SELECT a.nino_id,
      count(*) FILTER (WHERE o.gas >= 0) AS con_avance,
      count(*) FILTER (WHERE o.gas IS NOT NULL) AS evaluados
    FROM atendidos a JOIN objetivo o ON o.plan_id = a.plan_id
    GROUP BY a.nino_id
  ),
  encuestas AS (
    SELECT a.nino_id, ult.comprension - pri.comprension AS d_comp, ult.carga - pri.carga AS d_carga
    FROM atendidos a
    JOIN LATERAL (SELECT ef.comprension, ef.carga, ef.respondida_en FROM encuesta_familia ef
                  WHERE ef.nino_id = a.nino_id ORDER BY ef.respondida_en LIMIT 1) pri ON true
    JOIN LATERAL (SELECT ef.comprension, ef.carga, ef.respondida_en FROM encuesta_familia ef
                  WHERE ef.nino_id = a.nino_id AND (ef.respondida_en AT TIME ZONE 'America/Santiago')::date <= p_hasta
                  ORDER BY ef.respondida_en DESC LIMIT 1) ult ON ult.respondida_en > pri.respondida_en
  ),
  por_nino AS (
    SELECT a.nino_id, a.disciplina, t.esperados, t.registrados, g.con_avance, g.evaluados, e.d_comp, e.d_carga,
      EXISTS (
        SELECT 1 FROM consentimiento c
        WHERE c.nino_id = a.nino_id AND c.actor IN ('escuela', 'salud') AND c.otorgado_en IS NOT NULL
          AND (c.otorgado_en AT TIME ZONE 'America/Santiago')::date <= p_hasta
          AND (c.revocado_en IS NULL OR (c.revocado_en AT TIME ZONE 'America/Santiago')::date >= p_desde)
          AND (c.vigente_hasta IS NULL OR c.vigente_hasta >= p_desde)
      ) AS coordinado
    FROM atendidos a
    LEFT JOIN tareas t ON t.nino_id = a.nino_id
    LEFT JOIN gas g ON g.nino_id = a.nino_id
    LEFT JOIN encuestas e ON e.nino_id = a.nino_id
  ),
  tamanos AS (SELECT pn.disciplina, count(*) AS n FROM por_nino pn GROUP BY pn.disciplina),
  filas AS (
    SELECT 'total'::text AS grupo, pn.* FROM por_nino pn
    UNION ALL
    SELECT CASE WHEN ta.n >= 5 THEN pn.disciplina ELSE 'otras' END, pn.*
    FROM por_nino pn JOIN tamanos ta ON ta.disciplina = pn.disciplina
  )
  SELECT f.grupo,
    array_agg(DISTINCT f.disciplina ORDER BY f.disciplina),
    count(*)::integer,
    CASE WHEN count(*) >= 5 THEN least(100, round(100 * sum(coalesce(f.registrados, 0)) / nullif(sum(f.esperados), 0)))::integer END,
    CASE WHEN count(*) >= 5 THEN round(avg(f.d_comp), 1) END,
    CASE WHEN count(*) >= 5 THEN round(100.0 * sum(coalesce(f.con_avance, 0)) / nullif(sum(f.evaluados), 0))::integer END,
    CASE WHEN count(*) >= 5 THEN round(avg(f.d_carga), 2) END,
    CASE WHEN count(*) >= 5 THEN round(100.0 * count(*) FILTER (WHERE f.coordinado) / count(*))::integer END
  FROM filas f
  GROUP BY f.grupo
$$;

REVOKE ALL ON FUNCTION nr_fundacion_admin(), nr_equipo_a_cargo(), nr_impacto(date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION nr_fundacion_admin(), nr_equipo_a_cargo(), nr_impacto(date, date) TO neurored_app;
