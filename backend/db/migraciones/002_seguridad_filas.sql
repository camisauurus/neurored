-- NeuroRed · Seguridad a nivel de fila (Row Level Security).
-- Segunda barrera: aunque el backend tenga un error, la base de datos no entrega filas de un niño
-- o niña sin vínculo vigente y consentimiento activo (Informe 2, "Estrategias de integración").
--
-- La API abre cada transacción con `SET LOCAL ROLE neurored_app` y `app.usuario_id`. Ese rol no es
-- dueño de las tablas ni tiene BYPASSRLS, así que las políticas se aplican aunque la conexión use
-- un usuario administrador. Migraciones y semilla corren como dueño y no pasan por las políticas.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neurored_app') THEN
    CREATE ROLE neurored_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;

-- El usuario que conecta debe poder asumir el rol.
DO $$
BEGIN
  EXECUTE format('GRANT neurored_app TO %I', current_user);
EXCEPTION WHEN others THEN
  RAISE NOTICE 'No se pudo otorgar neurored_app a %: %', current_user, SQLERRM;
END $$;

GRANT USAGE ON SCHEMA public TO neurored_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO neurored_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO neurored_app;
-- Auditoría: solo inserción y lectura (además del disparador que impide modificarla).
REVOKE UPDATE, DELETE ON auditoria FROM neurored_app;

-- ---------- Funciones de acceso ----------

CREATE FUNCTION nr_usuario() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.usuario_id', true), '')::uuid
$$;

-- ¿El usuario en sesión tiene un vínculo vigente con el niño o niña? (aunque su permiso haya vencido)
CREATE FUNCTION nr_vinculado(p_nino uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM vinculo v JOIN usuario u ON u.id = v.usuario_id
    WHERE v.usuario_id = nr_usuario() AND v.nino_id = p_nino AND v.vigente AND u.activo
  )
$$;

-- ¿Es representante legal del niño o niña? (administra los consentimientos)
CREATE FUNCTION nr_es_representante(p_nino uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM vinculo v JOIN usuario u ON u.id = v.usuario_id
    WHERE v.usuario_id = nr_usuario() AND v.nino_id = p_nino AND v.vigente AND v.es_representante
      AND u.activo AND u.rol = 'cuidador'
  )
$$;

-- Regla central (deny by default): rol + vínculo vigente + consentimiento activo.
--   cuidador  → vínculo vigente.
--   terapeuta → vínculo + consentimiento 'terapeuta' a su nombre.
--   docente   → vínculo + consentimiento 'escuela' a su nombre, sin revocar ni vencer.
--   salud     → vínculo + consentimiento 'salud' a su nombre, sin revocar ni vencer.
--   admin     → nunca ve datos clínicos individuales.
CREATE FUNCTION nr_puede_ver_nino(p_nino uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM usuario u
    JOIN vinculo v ON v.usuario_id = u.id AND v.nino_id = p_nino AND v.vigente
    WHERE u.id = nr_usuario() AND u.activo
      AND (
        u.rol = 'cuidador'
        OR EXISTS (
          SELECT 1 FROM consentimiento c
          WHERE c.nino_id = p_nino AND c.usuario_id = u.id
            AND c.actor = CASE u.rol WHEN 'terapeuta' THEN 'terapeuta'::actor_consentimiento
                                      WHEN 'docente'   THEN 'escuela'::actor_consentimiento
                                      WHEN 'salud'     THEN 'salud'::actor_consentimiento END
            AND c.otorgado_en IS NOT NULL AND c.revocado_en IS NULL
            AND (c.vigente_hasta IS NULL OR c.vigente_hasta >= current_date)
        )
      )
  )
$$;

CREATE FUNCTION nr_puede_ver_plan(p_plan uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT nr_puede_ver_nino((SELECT nino_id FROM plan_terapeutico WHERE id = p_plan))
$$;

CREATE FUNCTION nr_puede_ver_estrategia(p_estrategia uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT nr_puede_ver_plan((SELECT plan_id FROM estrategia WHERE id = p_estrategia))
$$;

CREATE FUNCTION nr_puede_ver_tarea(p_tarea uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT nr_puede_ver_estrategia((SELECT estrategia_id FROM tarea_hogar WHERE id = p_tarea))
$$;

-- ---------- Políticas ----------

ALTER TABLE nino ENABLE ROW LEVEL SECURITY;
CREATE POLICY nino_acceso ON nino FOR SELECT USING (nr_vinculado(id));

ALTER TABLE vinculo ENABLE ROW LEVEL SECURITY;
CREATE POLICY vinculo_propio ON vinculo FOR SELECT USING (usuario_id = nr_usuario() OR nr_puede_ver_nino(nino_id));

ALTER TABLE consentimiento ENABLE ROW LEVEL SECURITY;
CREATE POLICY consentimiento_lectura ON consentimiento FOR SELECT
  USING (usuario_id = nr_usuario() OR nr_es_representante(nino_id) OR nr_puede_ver_nino(nino_id));
-- Solo el representante legal otorga o revoca.
CREATE POLICY consentimiento_cambio ON consentimiento FOR UPDATE
  USING (nr_es_representante(nino_id)) WITH CHECK (nr_es_representante(nino_id));

ALTER TABLE documento ENABLE ROW LEVEL SECURITY;
CREATE POLICY documento_acceso ON documento USING (nr_puede_ver_nino(nino_id)) WITH CHECK (nr_puede_ver_nino(nino_id));

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['plan_terapeutico'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (nr_puede_ver_nino(nino_id)) WITH CHECK (nr_puede_ver_nino(nino_id))', t || '_acceso', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['objetivo', 'estrategia', 'sesion', 'registro', 'propuesta', 'traduccion', 'orientacion_aula', 'alerta'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (nr_puede_ver_plan(plan_id)) WITH CHECK (nr_puede_ver_plan(plan_id))', t || '_acceso', t);
  END LOOP;
END $$;

ALTER TABLE tarea_hogar ENABLE ROW LEVEL SECURITY;
CREATE POLICY tarea_hogar_acceso ON tarea_hogar
  USING (nr_puede_ver_estrategia(estrategia_id)) WITH CHECK (nr_puede_ver_estrategia(estrategia_id));

ALTER TABLE registro_hogar ENABLE ROW LEVEL SECURITY;
CREATE POLICY registro_hogar_acceso ON registro_hogar
  USING (nr_puede_ver_tarea(tarea_id)) WITH CHECK (nr_puede_ver_tarea(tarea_id));
