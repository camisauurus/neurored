-- NeuroRed · Lo que necesitan los servicios de la familia (B01–B23) y su barrera en la base.
--
-- La regla general (002) le deja a la persona cuidadora con vínculo vigente ver y modificar el plan
-- completo de su hijo o hija: propuestas del Analista, indicaciones de salud (con medicación),
-- alertas del equipo y borradores sin aprobar. Lo que la familia debe ver es lo que la terapeuta ya
-- aprobó para ella. Como con el docente (005) y salud (006), las políticas RESTRICTIVE de abajo se
-- suman (AND) a las existentes y la limitan a lo suyo, aunque el servicio tuviera un error.

-- ---------- Contenido educativo (catálogo de la fundación) ----------

-- Glosario: palabras técnicas explicadas en simple. El id es estable porque los textos lo citan
-- como [[texto|id]] y las tareas e informes guardan la lista de ids.
CREATE TABLE termino_glosario (
  id          text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{2,40}$'),
  termino     text NOT NULL,
  corta       text NOT NULL,
  explicacion text NOT NULL,
  ejemplo     text
);

-- Cápsulas educativas breves, revisadas por una terapeuta antes de publicarse.
CREATE TABLE capsula (
  id           text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{2,40}$'),
  titulo       text NOT NULL,
  duracion_min smallint NOT NULL CHECK (duracion_min BETWEEN 1 AND 15),
  disciplina   disciplina NOT NULL,
  parrafos     text[] NOT NULL CHECK (cardinality(parrafos) > 0),
  icono        text NOT NULL CHECK (icono IN ('movimiento', 'imagenes', 'rutina')),
  revisada_por uuid NOT NULL REFERENCES usuario(id),
  recomendada  boolean NOT NULL DEFAULT false,
  orden        smallint NOT NULL DEFAULT 0
);
-- Una sola cápsula recomendada a la vez.
CREATE UNIQUE INDEX capsula_una_recomendada ON capsula (recomendada) WHERE recomendada;

-- El catálogo lo lee cualquier persona con sesión; solo se carga como dueño (semilla o administración).
ALTER TABLE termino_glosario ENABLE ROW LEVEL SECURITY;
CREATE POLICY termino_glosario_lectura ON termino_glosario FOR SELECT USING (nr_usuario() IS NOT NULL);
ALTER TABLE capsula ENABLE ROW LEVEL SECURITY;
CREATE POLICY capsula_lectura ON capsula FOR SELECT USING (nr_usuario() IS NOT NULL);
GRANT SELECT ON termino_glosario, capsula TO neurored_app;

-- ---------- Lo propio de cada persona: glosario guardado, cápsulas vistas y perfil de lectura ----------

CREATE TABLE glosario_guardado (
  usuario_id  uuid NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  termino_id  text NOT NULL REFERENCES termino_glosario(id) ON DELETE CASCADE,
  guardado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, termino_id)
);

CREATE TABLE capsula_lectura (
  usuario_id  uuid NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  capsula_id  text NOT NULL REFERENCES capsula(id) ON DELETE CASCADE,
  vista_en    timestamptz NOT NULL DEFAULT now(),
  opinion     text CHECK (opinion IN ('si', 'a_medias', 'no')),
  PRIMARY KEY (usuario_id, capsula_id)
);

-- Cómo prefiere leer la familia (B19): el Agente Traductor lo usa para el nivel del informe.
CREATE TABLE perfil_lectura (
  usuario_id     uuid PRIMARY KEY REFERENCES usuario(id) ON DELETE CASCADE,
  nivel          nivel_lectura NOT NULL DEFAULT 'basico',
  con_ejemplos   boolean NOT NULL DEFAULT true,
  paso_a_paso    boolean NOT NULL DEFAULT true,
  con_imagenes   boolean NOT NULL DEFAULT false,
  minutos_semana smallint NOT NULL DEFAULT 15 CHECK (minutos_semana IN (5, 15, 30)),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['glosario_guardado', 'capsula_lectura', 'perfil_lectura'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (usuario_id = nr_usuario()) WITH CHECK (usuario_id = nr_usuario())', t || '_propio', t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE ON glosario_guardado, capsula_lectura, perfil_lectura TO neurored_app;

-- ---------- Dudas de la familia (B17) ----------

-- La duda le llega a la terapeuta como alerta (C17); aquí queda el registro con su autor.
CREATE TABLE duda (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nino_id       uuid NOT NULL REFERENCES nino(id) ON DELETE RESTRICT,
  autor_id      uuid NOT NULL REFERENCES usuario(id) ON DELETE RESTRICT,
  tema          text NOT NULL CHECK (tema IN ('tarea', 'informe', 'otro')),
  texto         text NOT NULL CHECK (char_length(texto) BETWEEN 1 AND 500),
  creada_en     timestamptz NOT NULL DEFAULT now(),
  respondida_en timestamptz
);
CREATE INDEX duda_nino ON duda (nino_id, creada_en DESC);

ALTER TABLE duda ENABLE ROW LEVEL SECURITY;
-- La familia ve las suyas; la terapeuta, las de sus pacientes. Docente y salud, ninguna.
CREATE POLICY duda_lectura ON duda FOR SELECT
  USING (nr_puede_ver_nino(nino_id) AND (autor_id = nr_usuario() OR nr_rol() = 'terapeuta'));
CREATE POLICY duda_nueva ON duda FOR INSERT
  WITH CHECK (nr_puede_ver_nino(nino_id) AND autor_id = nr_usuario() AND nr_rol() = 'cuidador');
CREATE POLICY duda_respondida ON duda FOR UPDATE
  USING (nr_puede_ver_nino(nino_id) AND nr_rol() = 'terapeuta') WITH CHECK (nr_rol() = 'terapeuta');
GRANT SELECT, INSERT, UPDATE ON duda TO neurored_app;

-- ---------- Marcar un informe como leído ----------

-- La familia no modifica informes: este es el único cambio que hace, y solo sobre uno aprobado que
-- puede ver. Devuelve false si no corresponde (no existe, no es suyo o no está aprobado).
CREATE FUNCTION nr_marcar_informe_leido(p_traduccion uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  IF nr_rol() IS DISTINCT FROM 'cuidador' THEN
    RETURN false;
  END IF;
  UPDATE traduccion SET leida_por_familia = true
  WHERE id = p_traduccion AND estado = 'aprobada' AND nr_puede_ver_plan(plan_id);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n = 1;
END $$;
REVOKE ALL ON FUNCTION nr_marcar_informe_leido(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION nr_marcar_informe_leido(uuid) TO neurored_app;

-- ---------- Barrera de la familia ----------

-- Informes: solo los aprobados por la terapeuta (nunca borradores) y sin modificarlos.
CREATE POLICY traduccion_familia ON traduccion AS RESTRICTIVE
  USING (nr_rol() IS DISTINCT FROM 'cuidador' OR estado = 'aprobada')
  WITH CHECK (nr_rol() IS DISTINCT FROM 'cuidador');

-- Registros del equipo, la escuela y salud: solo los que el equipo marcó como visibles para la
-- familia, y no los escribe.
CREATE POLICY registro_familia ON registro AS RESTRICTIVE
  USING (nr_rol() IS DISTINCT FROM 'cuidador' OR visible_familia)
  WITH CHECK (nr_rol() IS DISTINCT FROM 'cuidador');

-- Alertas: crea las suyas (urgencia, duda, permiso) y las ve para no repetir un aviso; no lee las
-- del Orquestador ni las resuelve.
CREATE POLICY alerta_familia_lectura ON alerta AS RESTRICTIVE FOR SELECT
  USING (nr_rol() IS DISTINCT FROM 'cuidador' OR origen IN ('familia_urgencia', 'familia_duda', 'familia_permiso'));
CREATE POLICY alerta_familia_nueva ON alerta AS RESTRICTIVE FOR INSERT
  WITH CHECK (nr_rol() IS DISTINCT FROM 'cuidador'
              OR (origen IN ('familia_urgencia', 'familia_duda', 'familia_permiso') AND registro_id IS NULL AND conflicto IS NULL));
CREATE POLICY alerta_familia_cambio ON alerta AS RESTRICTIVE FOR UPDATE USING (nr_rol() IS DISTINCT FROM 'cuidador');
CREATE POLICY alerta_familia_borrado ON alerta AS RESTRICTIVE FOR DELETE USING (nr_rol() IS DISTINCT FROM 'cuidador');

-- Lo registrado en casa: ve el de su hijo o hija, escribe y corrige solo lo propio, no borra.
CREATE POLICY registro_hogar_familia_nuevo ON registro_hogar AS RESTRICTIVE FOR INSERT
  WITH CHECK (nr_rol() IS DISTINCT FROM 'cuidador' OR autor_id = nr_usuario());
CREATE POLICY registro_hogar_familia_cambio ON registro_hogar AS RESTRICTIVE FOR UPDATE
  USING (nr_rol() IS DISTINCT FROM 'cuidador' OR autor_id = nr_usuario())
  WITH CHECK (nr_rol() IS DISTINCT FROM 'cuidador' OR autor_id = nr_usuario());
CREATE POLICY registro_hogar_familia_borrado ON registro_hogar AS RESTRICTIVE FOR DELETE
  USING (nr_rol() IS DISTINCT FROM 'cuidador');

DO $$
DECLARE t text; op text;
BEGIN
  -- Lo que no es para la familia: el trabajo interno del equipo.
  FOREACH t IN ARRAY ARRAY['propuesta', 'orientacion_aula', 'documento', 'evento_ficha'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE USING (nr_rol() IS DISTINCT FROM ''cuidador'')', t || '_sin_familia', t);
  END LOOP;
  -- El plan lo lee, pero no lo modifica.
  FOREACH t IN ARRAY ARRAY['plan_terapeutico', 'objetivo', 'estrategia', 'sesion', 'tarea_hogar'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR INSERT WITH CHECK (nr_rol() IS DISTINCT FROM ''cuidador'')', t || '_familia_nuevo', t);
    FOREACH op IN ARRAY ARRAY['UPDATE', 'DELETE'] LOOP
      EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR %s USING (nr_rol() IS DISTINCT FROM ''cuidador'')', t || '_familia_' || lower(op), t, op);
    END LOOP;
  END LOOP;
END $$;
