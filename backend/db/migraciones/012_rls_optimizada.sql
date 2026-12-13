-- NeuroRed · Seguridad por filas optimizada (Informe 3, 5.2.4).
--
-- La prueba de carga (scripts/carga.ts) mostró que las políticas de lectura llamaban a la función
-- de acceso (nr_puede_ver_plan / nr_puede_ver_nino) una vez por fila: con ~3.800 propuestas, listar
-- las pendientes de una terapeuta tomaba más de un segundo. Aquí el conjunto de niños, niñas, planes,
-- estrategias y tareas accesibles se calcula UNA vez por consulta (subconsulta no correlacionada, que
-- PostgreSQL resuelve como tabla hash) y cada fila solo se busca en ese conjunto.
--
-- La regla de acceso es exactamente la misma de 002_seguridad_filas.sql (vínculo vigente, usuario
-- activo y, salvo la familia, consentimiento vigente del actor que corresponde a su rol): las
-- funciones nuevas la recorren para todos los niños en vez de para uno. Las condiciones de escritura
-- (WITH CHECK) no cambian: afectan a una fila por vez y siguen usando las funciones por fila.
-- Además, nr_rol() y nr_usuario() dentro de las políticas se envuelven en (SELECT …) para que se
-- evalúen una vez por consulta y no por fila (mismo valor: son STABLE dentro de la consulta).

CREATE FUNCTION nr_ninos_visibles() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT v.nino_id
  FROM usuario u
  JOIN vinculo v ON v.usuario_id = u.id AND v.vigente
  WHERE u.id = nr_usuario() AND u.activo
    AND (
      u.rol = 'cuidador'
      OR EXISTS (
        SELECT 1 FROM consentimiento c
        WHERE c.nino_id = v.nino_id AND c.usuario_id = u.id
          AND c.actor = CASE u.rol WHEN 'terapeuta' THEN 'terapeuta'::actor_consentimiento
                                    WHEN 'docente'   THEN 'escuela'::actor_consentimiento
                                    WHEN 'salud'     THEN 'salud'::actor_consentimiento END
          AND c.otorgado_en IS NOT NULL AND c.revocado_en IS NULL
          AND (c.vigente_hasta IS NULL OR c.vigente_hasta >= current_date)
      )
    )
$$;

-- Misma regla que nr_vinculado(): vínculo vigente de un usuario activo (política de `nino`).
CREATE FUNCTION nr_ninos_vinculados() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT v.nino_id FROM vinculo v JOIN usuario u ON u.id = v.usuario_id
  WHERE v.usuario_id = nr_usuario() AND v.vigente AND u.activo
$$;

CREATE FUNCTION nr_planes_visibles() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id FROM plan_terapeutico p WHERE p.nino_id IN (SELECT nr_ninos_visibles())
$$;

CREATE FUNCTION nr_estrategias_visibles() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT e.id FROM estrategia e WHERE e.plan_id IN (SELECT nr_planes_visibles())
$$;

CREATE FUNCTION nr_tareas_visibles() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id FROM tarea_hogar t WHERE t.estrategia_id IN (SELECT nr_estrategias_visibles())
$$;

REVOKE ALL ON FUNCTION nr_ninos_vinculados(), nr_ninos_visibles(), nr_planes_visibles(), nr_estrategias_visibles(), nr_tareas_visibles() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION nr_ninos_vinculados(), nr_ninos_visibles(), nr_planes_visibles(), nr_estrategias_visibles(), nr_tareas_visibles() TO neurored_app;

-- Lectura por conjunto (USING); WITH CHECK queda igual.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['objetivo', 'estrategia', 'sesion', 'registro', 'propuesta', 'traduccion', 'orientacion_aula', 'alerta', 'evento_ficha'] LOOP
    EXECUTE format('ALTER POLICY %I ON %I USING (plan_id IN (SELECT nr_planes_visibles()))', t || '_acceso', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['plan_terapeutico', 'documento'] LOOP
    EXECUTE format('ALTER POLICY %I ON %I USING (nino_id IN (SELECT nr_ninos_visibles()))', t || '_acceso', t);
  END LOOP;
  IF to_regclass('fragmento') IS NOT NULL THEN
    ALTER POLICY fragmento_acceso ON fragmento USING (nino_id IN (SELECT nr_ninos_visibles()));
  END IF;
END $$;

ALTER POLICY nino_acceso ON nino USING (id IN (SELECT nr_ninos_vinculados()));
ALTER POLICY tarea_hogar_acceso ON tarea_hogar USING (estrategia_id IN (SELECT nr_estrategias_visibles()));
ALTER POLICY registro_hogar_acceso ON registro_hogar USING (tarea_id IN (SELECT nr_tareas_visibles()));
ALTER POLICY vinculo_propio ON vinculo USING (usuario_id = (SELECT nr_usuario()) OR nino_id IN (SELECT nr_ninos_visibles()));
ALTER POLICY consentimiento_lectura ON consentimiento
  USING (usuario_id = (SELECT nr_usuario()) OR nr_es_representante(nino_id) OR nino_id IN (SELECT nr_ninos_visibles()));
ALTER POLICY duda_lectura ON duda
  USING (nino_id IN (SELECT nr_ninos_visibles()) AND (autor_id = (SELECT nr_usuario()) OR (SELECT nr_rol()) = 'terapeuta'));

-- nr_rol() y nr_usuario() una vez por consulta en el resto de las políticas (reemplazo textual sobre
-- la expresión que guarda PostgreSQL; la lógica no cambia).
DO $$
DECLARE
  p record;
  usando text;
  chequeo text;
  sentencia text;
BEGIN
  FOR p IN
    SELECT policyname, tablename, qual, with_check FROM pg_policies
    WHERE schemaname = 'public'
      AND (qual ~ 'nr_(rol|usuario)\(\)' OR with_check ~ 'nr_(rol|usuario)\(\)')
  LOOP
    usando := regexp_replace(p.qual, '(?<!SELECT )nr_(rol|usuario)\(\)', '(SELECT nr_\1())', 'g');
    chequeo := regexp_replace(p.with_check, '(?<!SELECT )nr_(rol|usuario)\(\)', '(SELECT nr_\1())', 'g');
    sentencia := format('ALTER POLICY %I ON %I', p.policyname, p.tablename);
    IF usando IS NOT NULL AND usando IS DISTINCT FROM p.qual THEN
      sentencia := sentencia || format(' USING (%s)', usando);
    END IF;
    IF chequeo IS NOT NULL AND chequeo IS DISTINCT FROM p.with_check THEN
      sentencia := sentencia || format(' WITH CHECK (%s)', chequeo);
    END IF;
    IF sentencia <> format('ALTER POLICY %I ON %I', p.policyname, p.tablename) THEN
      EXECUTE sentencia;
    END IF;
  END LOOP;
END $$;
