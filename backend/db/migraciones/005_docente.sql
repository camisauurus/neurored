-- NeuroRed · Lo que necesitan los servicios del docente (D01–D08) y una barrera más estrecha para él.
--
-- La regla general (002) deja ver el plan completo de un niño o niña a quien tiene vínculo y
-- consentimiento. Para el docente eso es demasiado: el consentimiento 'escuela' dice "solo las
-- estrategias para el aula, nunca diagnósticos ni medicación". Las políticas RESTRICTIVE de abajo se
-- suman (AND) a las existentes y limitan al docente a lo suyo, aunque el servicio tuviera un error.

-- Rol del usuario en sesión (nulo fuera de `comoUsuario`).
CREATE FUNCTION nr_rol() RETURNS rol
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT rol FROM usuario WHERE id = nr_usuario() AND activo
$$;

-- Terapeuta responsable del niño o niña (vínculo y consentimiento vigente), para avisar al docente a
-- quién llegó su observación sin dejarle leer los consentimientos ajenos. Solo responde si quien
-- pregunta puede ver al niño o niña.
CREATE FUNCTION nr_terapeuta_responsable(p_nino uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u.id
  FROM vinculo v JOIN usuario u ON u.id = v.usuario_id
  JOIN consentimiento c ON c.nino_id = v.nino_id AND c.usuario_id = u.id AND c.actor = 'terapeuta'
  WHERE nr_puede_ver_nino(p_nino) AND v.nino_id = p_nino AND v.vigente AND u.activo AND u.rol = 'terapeuta'
    AND c.otorgado_en IS NOT NULL AND c.revocado_en IS NULL
    AND (c.vigente_hasta IS NULL OR c.vigente_hasta >= current_date)
  ORDER BY c.otorgado_en, u.nombre
  LIMIT 1
$$;
GRANT EXECUTE ON FUNCTION nr_rol(), nr_terapeuta_responsable(uuid) TO neurored_app;

-- ---------- Preferencias de notificación (D08; luego salud y familia) ----------

CREATE TABLE preferencia_notificacion (
  usuario_id     uuid PRIMARY KEY REFERENCES usuario(id) ON DELETE CASCADE,
  datos          jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(datos) = 'object'),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE preferencia_notificacion ENABLE ROW LEVEL SECURITY;
CREATE POLICY preferencia_propia ON preferencia_notificacion
  USING (usuario_id = nr_usuario()) WITH CHECK (usuario_id = nr_usuario());
GRANT SELECT, INSERT, UPDATE ON preferencia_notificacion TO neurored_app;

-- ---------- Barrera del docente ----------

-- Registros: solo sus propias observaciones del aula (nunca sesiones ni indicaciones de salud).
CREATE POLICY registro_docente ON registro AS RESTRICTIVE
  USING (nr_rol() IS DISTINCT FROM 'docente' OR (tipo = 'observacion_escolar' AND autor_id = nr_usuario()))
  WITH CHECK (nr_rol() IS DISTINCT FROM 'docente' OR (tipo = 'observacion_escolar' AND autor_id = nr_usuario()));

-- Orientaciones: solo las dirigidas a él y ya aprobadas por la terapeuta.
CREATE POLICY orientacion_docente ON orientacion_aula AS RESTRICTIVE
  USING (nr_rol() IS DISTINCT FROM 'docente' OR (docente_id = nr_usuario() AND estado = 'aprobada'))
  WITH CHECK (nr_rol() IS DISTINCT FROM 'docente' OR (docente_id = nr_usuario() AND estado = 'aprobada'));

-- Vínculos y consentimientos: solo los propios (no sabe quién más atiende al niño o niña).
CREATE POLICY vinculo_docente ON vinculo AS RESTRICTIVE FOR SELECT
  USING (nr_rol() IS DISTINCT FROM 'docente' OR usuario_id = nr_usuario());
CREATE POLICY consentimiento_docente ON consentimiento AS RESTRICTIVE FOR SELECT
  USING (nr_rol() IS DISTINCT FROM 'docente' OR usuario_id = nr_usuario());

-- El resto del plan no es para el aula. El historial de la ficha admite que el docente agregue su
-- evento ("Registró una observación del aula"), pero no leerlo.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['objetivo', 'estrategia', 'sesion', 'propuesta', 'traduccion', 'alerta', 'tarea_hogar', 'registro_hogar', 'documento'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE USING (nr_rol() IS DISTINCT FROM ''docente'')', t || '_sin_docente', t);
  END LOOP;
END $$;
CREATE POLICY evento_ficha_sin_docente ON evento_ficha AS RESTRICTIVE FOR SELECT
  USING (nr_rol() IS DISTINCT FROM 'docente');
