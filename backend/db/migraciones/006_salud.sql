-- NeuroRed · Lo que necesitan los servicios de salud (E01–E07) y su barrera en la base.
--
-- Como con el docente (005), la regla general le dejaría ver y modificar el plan completo. La
-- profesional de salud ve la evolución integral (sesiones, hogar, escuela, objetivo) y registra
-- indicaciones; no ve propuestas, traducciones, orientaciones ni documentos, no modifica el plan y
-- de las alertas solo ve las que nacieron de sus propias indicaciones.

-- Terapeuta a quien avisar de un posible conflicto: la de la disciplina de la estrategia si la hay,
-- si no, la responsable. Solo responde si quien pregunta puede ver al niño o niña.
CREATE FUNCTION nr_terapeuta_de(p_nino uuid, p_disciplina disciplina) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u.id
  FROM vinculo v JOIN usuario u ON u.id = v.usuario_id
  JOIN consentimiento c ON c.nino_id = v.nino_id AND c.usuario_id = u.id AND c.actor = 'terapeuta'
  WHERE nr_puede_ver_nino(p_nino) AND v.nino_id = p_nino AND v.vigente AND u.activo AND u.rol = 'terapeuta'
    AND c.otorgado_en IS NOT NULL AND c.revocado_en IS NULL
    AND (c.vigente_hasta IS NULL OR c.vigente_hasta >= current_date)
  ORDER BY (u.disciplina = p_disciplina) DESC, c.otorgado_en, u.nombre
  LIMIT 1
$$;
GRANT EXECUTE ON FUNCTION nr_terapeuta_de(uuid, disciplina) TO neurored_app;

-- Registros: lee la evolución; solo escribe sus propias indicaciones y no modifica nada.
CREATE POLICY registro_salud_nuevo ON registro AS RESTRICTIVE FOR INSERT
  WITH CHECK (nr_rol() IS DISTINCT FROM 'salud' OR (tipo = 'indicacion_salud' AND autor_id = nr_usuario()));
CREATE POLICY registro_salud_cambio ON registro AS RESTRICTIVE FOR UPDATE USING (nr_rol() IS DISTINCT FROM 'salud');
CREATE POLICY registro_salud_borrado ON registro AS RESTRICTIVE FOR DELETE USING (nr_rol() IS DISTINCT FROM 'salud');

-- Alertas: solo las de conflicto de sus propias indicaciones; las crea (vía el Orquestador) pero no
-- las resuelve: eso es de la terapeuta.
CREATE POLICY alerta_salud_lectura ON alerta AS RESTRICTIVE FOR SELECT
  USING (nr_rol() IS DISTINCT FROM 'salud' OR registro_id IN (SELECT id FROM registro WHERE autor_id = nr_usuario()));
CREATE POLICY alerta_salud_nueva ON alerta AS RESTRICTIVE FOR INSERT
  WITH CHECK (nr_rol() IS DISTINCT FROM 'salud'
              OR (origen = 'conflicto' AND registro_id IN (SELECT id FROM registro WHERE autor_id = nr_usuario())));
CREATE POLICY alerta_salud_cambio ON alerta AS RESTRICTIVE FOR UPDATE USING (nr_rol() IS DISTINCT FROM 'salud');
CREATE POLICY alerta_salud_borrado ON alerta AS RESTRICTIVE FOR DELETE USING (nr_rol() IS DISTINCT FROM 'salud');

-- Vínculos y consentimientos: solo los propios.
CREATE POLICY vinculo_salud ON vinculo AS RESTRICTIVE FOR SELECT
  USING (nr_rol() IS DISTINCT FROM 'salud' OR usuario_id = nr_usuario());
CREATE POLICY consentimiento_salud ON consentimiento AS RESTRICTIVE FOR SELECT
  USING (nr_rol() IS DISTINCT FROM 'salud' OR usuario_id = nr_usuario());

DO $$
DECLARE t text; op text;
BEGIN
  -- Lo que no es para salud.
  FOREACH t IN ARRAY ARRAY['propuesta', 'traduccion', 'orientacion_aula', 'documento'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE USING (nr_rol() IS DISTINCT FROM ''salud'')', t || '_sin_salud', t);
  END LOOP;
  -- El plan lo lee, pero no lo modifica.
  FOREACH t IN ARRAY ARRAY['plan_terapeutico', 'objetivo', 'estrategia', 'sesion', 'tarea_hogar', 'registro_hogar'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR INSERT WITH CHECK (nr_rol() IS DISTINCT FROM ''salud'')', t || '_salud_nuevo', t);
    FOREACH op IN ARRAY ARRAY['UPDATE', 'DELETE'] LOOP
      EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR %s USING (nr_rol() IS DISTINCT FROM ''salud'')', t || '_salud_' || lower(op), t, op);
    END LOOP;
  END LOOP;
END $$;

-- El historial de la ficha: agrega su evento, no lo lee.
CREATE POLICY evento_ficha_sin_salud ON evento_ficha AS RESTRICTIVE FOR SELECT
  USING (nr_rol() IS DISTINCT FROM 'salud');
