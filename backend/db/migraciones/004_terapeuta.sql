-- NeuroRed · Lo que necesitan los servicios de la terapeuta (C01–C18).

-- Recomendación para la casa de una sesión (C07): la familia solo la ve después de aprobarse.
ALTER TABLE registro ADD COLUMN recomendacion_casa text;

-- Tarea para el hogar que nació al aprobar la traducción (C13).
ALTER TABLE traduccion ADD COLUMN tarea_id uuid REFERENCES tarea_hogar(id);

-- Historial de la ficha (C06): lo que el equipo ve como "quién cambió qué". Es distinto de la
-- auditoría técnica: aquí el autor puede ser un agente ("Agente Analista") y el texto es legible.
CREATE TABLE evento_ficha (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id  uuid NOT NULL REFERENCES plan_terapeutico(id) ON DELETE RESTRICT,
  fecha    timestamptz NOT NULL DEFAULT now(),
  autor    text NOT NULL,
  accion   text NOT NULL,
  detalle  text
);
CREATE INDEX evento_ficha_plan ON evento_ficha (plan_id, fecha DESC);

ALTER TABLE evento_ficha ENABLE ROW LEVEL SECURITY;
CREATE POLICY evento_ficha_acceso ON evento_ficha
  USING (nr_puede_ver_plan(plan_id)) WITH CHECK (nr_puede_ver_plan(plan_id));
GRANT SELECT, INSERT ON evento_ficha TO neurored_app;

-- Una decisión no se cambia: una propuesta o traducción decidida ya no vuelve a pendiente.
CREATE FUNCTION nr_decision_final() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.estado <> 'pendiente' AND NEW.estado IS DISTINCT FROM OLD.estado THEN
    RAISE EXCEPTION 'una % ya decidida no cambia de estado', TG_TABLE_NAME;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER propuesta_decision_final BEFORE UPDATE ON propuesta
  FOR EACH ROW EXECUTE FUNCTION nr_decision_final();
CREATE TRIGGER traduccion_decision_final BEFORE UPDATE ON traduccion
  FOR EACH ROW EXECUTE FUNCTION nr_decision_final();
CREATE TRIGGER orientacion_decision_final BEFORE UPDATE ON orientacion_aula
  FOR EACH ROW EXECUTE FUNCTION nr_decision_final();

-- Búsquedas frecuentes de Pendientes.
CREATE INDEX propuesta_pendiente ON propuesta (plan_id) WHERE estado = 'pendiente';
CREATE INDEX traduccion_pendiente ON traduccion (plan_id) WHERE estado = 'pendiente';
CREATE INDEX alerta_abierta ON alerta (plan_id) WHERE revisada_en IS NULL;
