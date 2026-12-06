-- NeuroRed · Esquema base (Informe 2, "Modelo y Administración de Base de Datos").
-- Núcleo relacional con UUID e integridad referencial; JSONB para contenido de forma variable.
-- Todos los datos de desarrollo y prueba son ficticios.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------- Catálogos ----------

CREATE TYPE rol AS ENUM ('cuidador', 'terapeuta', 'docente', 'salud', 'admin');
CREATE TYPE disciplina AS ENUM (
  'terapia_ocupacional', 'fonoaudiologia', 'psicologia', 'neurociencias', 'equinoterapia', 'psicopedagogia'
);
CREATE TYPE actor_consentimiento AS ENUM ('terapeuta', 'escuela', 'salud');
CREATE TYPE estado_revision AS ENUM ('pendiente', 'aprobada', 'rechazada');
CREATE TYPE tipo_registro AS ENUM ('sesion', 'observacion_escolar', 'indicacion_salud');
CREATE TYPE resultado_tarea AS ENUM ('funciono', 'no_funciono', 'no_pude');
CREATE TYPE origen_alerta AS ENUM ('familia_urgencia', 'familia_duda', 'familia_permiso', 'conflicto');
CREATE TYPE nivel_lectura AS ENUM ('basico', 'intermedio', 'detallado');

-- ---------- Identidad ----------

CREATE TABLE fundacion (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre     text NOT NULL UNIQUE,
  creada_en  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE usuario (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fundacion_id     uuid NOT NULL REFERENCES fundacion(id) ON DELETE RESTRICT,
  rol              rol NOT NULL,
  email            text NOT NULL UNIQUE CHECK (email = lower(email)),
  clave_hash       text NOT NULL,              -- Argon2id (NIST SP 800-63B)
  nombre           text NOT NULL,
  nombre_corto     text NOT NULL,
  iniciales        text NOT NULL,
  telefono         text,
  disciplina       disciplina,
  cargo            text,
  institucion      text,
  requiere_2_pasos boolean NOT NULL,
  totp_secreto     text,                        -- base32; nulo = 2 pasos aún no configurado
  activo           boolean NOT NULL DEFAULT true,
  ultimo_ingreso   timestamptz,
  creado_en        timestamptz NOT NULL DEFAULT now(),
  -- Terapeutas, administración y salud usan verificación en 2 pasos (RF01).
  CHECK (rol IN ('cuidador', 'docente') OR requiere_2_pasos),
  CHECK ((rol = 'terapeuta') = (disciplina IS NOT NULL))
);

-- Códigos de respaldo de la verificación en 2 pasos (A03). Solo su hash; cada uno sirve una vez.
CREATE TABLE codigo_respaldo (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id  uuid NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  codigo_hash text NOT NULL,
  usado_en    timestamptz
);

-- Sesiones de renovación (token rotativo en cookie HttpOnly). Solo se guarda el SHA-256.
CREATE TABLE sesion_auth (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id    uuid NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  familia       uuid NOT NULL,                -- cadena de rotación: reutilizar uno viejo revoca toda la familia
  token_hash    text NOT NULL UNIQUE,
  creada_en     timestamptz NOT NULL DEFAULT now(),
  ultimo_uso    timestamptz NOT NULL DEFAULT now(),
  expira_en     timestamptz NOT NULL,
  revocada_en   timestamptz
);
CREATE INDEX sesion_auth_familia ON sesion_auth (familia);

-- Intentos fallidos de inicio de sesión (RNF02: bloqueo de 15 min tras 5).
CREATE TABLE intento_login (
  id         bigserial PRIMARY KEY,
  email      text NOT NULL,
  ip         inet,
  creado_en  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX intento_login_email ON intento_login (email, creado_en DESC);

-- ---------- Niños, vínculos y consentimientos ----------

CREATE TABLE nino (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fundacion_id  uuid NOT NULL REFERENCES fundacion(id) ON DELETE RESTRICT,
  codigo        text NOT NULL UNIQUE,          -- "NR-0142"; en el MVP no se guarda el nombre completo
  inicial       text NOT NULL,
  edad          smallint NOT NULL CHECK (edad BETWEEN 0 AND 18),
  equipo        disciplina[] NOT NULL DEFAULT '{}',
  curso         text
);

CREATE TABLE vinculo (
  usuario_id  uuid NOT NULL REFERENCES usuario(id) ON DELETE RESTRICT,
  nino_id     uuid NOT NULL REFERENCES nino(id) ON DELETE RESTRICT,
  vigente     boolean NOT NULL DEFAULT true,
  parentesco  text,
  es_representante boolean NOT NULL DEFAULT false,
  PRIMARY KEY (usuario_id, nino_id)            -- un usuario no se vincula dos veces al mismo niño o niña
);

CREATE TABLE consentimiento (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nino_id          uuid NOT NULL REFERENCES nino(id) ON DELETE RESTRICT,
  actor            actor_consentimiento NOT NULL,
  usuario_id       uuid REFERENCES usuario(id) ON DELETE RESTRICT,  -- nulo: tipo de profesional aún no asignado
  especialidad     text,
  alcance          text NOT NULL,
  vigente_hasta    date,
  otorgado_en      timestamptz,               -- nulo: nunca se autorizó
  otorgado_por     uuid REFERENCES usuario(id),
  revocado_en      timestamptz,
  revocado_por     uuid REFERENCES usuario(id),
  CHECK (usuario_id IS NOT NULL OR especialidad IS NOT NULL),
  CHECK (revocado_en IS NULL OR otorgado_en IS NOT NULL)
);
CREATE INDEX consentimiento_nino ON consentimiento (nino_id, actor);

-- ---------- Plan terapéutico ----------

CREATE TABLE plan_terapeutico (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nino_id    uuid NOT NULL UNIQUE REFERENCES nino(id) ON DELETE RESTRICT,  -- un solo plan por niño o niña
  creado_en  timestamptz NOT NULL DEFAULT now(),
  limite_tareas_semana smallint NOT NULL DEFAULT 3 CHECK (limite_tareas_semana BETWEEN 1 AND 7)
);

CREATE TABLE objetivo (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id       uuid NOT NULL REFERENCES plan_terapeutico(id) ON DELETE RESTRICT,
  titulo        text NOT NULL,
  meta_dias     smallint NOT NULL CHECK (meta_dias > 0),
  dias_logrados smallint NOT NULL DEFAULT 0 CHECK (dias_logrados >= 0),
  gas           smallint CHECK (gas BETWEEN -2 AND 2),
  revision      date
);

CREATE TABLE estrategia (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id      uuid NOT NULL REFERENCES plan_terapeutico(id) ON DELETE RESTRICT,
  disciplina   disciplina NOT NULL,
  titulo       text NOT NULL,
  descripcion  text NOT NULL,
  activa       boolean NOT NULL DEFAULT true,
  creada_en    timestamptz NOT NULL DEFAULT now()
);

-- Agenda de sesiones (próxima sesión que ve la familia).
CREATE TABLE sesion (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id      uuid NOT NULL REFERENCES plan_terapeutico(id) ON DELETE RESTRICT,
  terapeuta_id uuid NOT NULL REFERENCES usuario(id) ON DELETE RESTRICT,
  disciplina   disciplina NOT NULL,
  inicio       timestamptz NOT NULL
);

-- Registro del equipo (sesión), la escuela (observación) o salud (indicación).
-- `contenido` es JSONB porque cada disciplina registra campos distintos; la indicación de salud
-- sigue una estructura compatible con HL7 FHIR.
CREATE TABLE registro (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id             uuid NOT NULL REFERENCES plan_terapeutico(id) ON DELETE RESTRICT,
  tipo                tipo_registro NOT NULL,
  autor_id            uuid NOT NULL REFERENCES usuario(id) ON DELETE RESTRICT,
  disciplina          disciplina,
  fecha               timestamptz NOT NULL DEFAULT now(),
  titulo              text NOT NULL,
  detalle             text NOT NULL,
  objetivo_id         uuid REFERENCES objetivo(id),
  estrategia_id       uuid REFERENCES estrategia(id),
  contenido           jsonb NOT NULL DEFAULT '{}'::jsonb,
  visible_familia     boolean NOT NULL DEFAULT false,
  visto_por_terapeuta boolean NOT NULL DEFAULT false
);
CREATE INDEX registro_plan ON registro (plan_id, fecha DESC);

-- Propuesta del Agente Analista: queda pendiente hasta que una terapeuta la decide.
CREATE TABLE propuesta (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id        uuid NOT NULL REFERENCES plan_terapeutico(id) ON DELETE RESTRICT,
  estrategia_id  uuid REFERENCES estrategia(id),
  disciplina     disciplina NOT NULL,
  pregunta       text NOT NULL,
  titulo         text NOT NULL,
  detalle        text NOT NULL,
  por_que        text NOT NULL,
  fuentes        jsonb NOT NULL DEFAULT '[]'::jsonb,  -- lista de {tipo, id, titulo, fragmento}
  para_familia   jsonb NOT NULL,
  tarea          jsonb,
  aula           jsonb,
  estado         estado_revision NOT NULL DEFAULT 'pendiente',
  creada_en      timestamptz NOT NULL DEFAULT now(),
  decidida_por   uuid REFERENCES usuario(id),
  decidida_en    timestamptz,
  motivo_rechazo text CHECK (motivo_rechazo IN ('no_calza', 'faltan_datos', 'contradice', 'otro')),
  comentario_rechazo text,
  CHECK ((estado = 'pendiente') = (decidida_por IS NULL)),
  CHECK (jsonb_typeof(fuentes) = 'array')
);

-- Traducción en lenguaje claro: la familia solo la ve si está aprobada (aprobada_por no nulo).
CREATE TABLE traduccion (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id          uuid NOT NULL REFERENCES plan_terapeutico(id) ON DELETE RESTRICT,
  propuesta_id     uuid REFERENCES propuesta(id) ON DELETE RESTRICT,
  disciplina       disciplina NOT NULL,
  periodo_desde    date NOT NULL,
  periodo_hasta    date NOT NULL,
  titulo           text NOT NULL,
  resumen          text NOT NULL,
  lo_que_vimos     text NOT NULL,
  lo_que_vamos_a_probar text NOT NULL,
  como_ayudar_en_casa   text NOT NULL,
  texto_original   text NOT NULL,
  terminos_glosario text[] NOT NULL DEFAULT '{}',
  comparacion      jsonb NOT NULL DEFAULT '[]'::jsonb,
  fuentes          text[] NOT NULL DEFAULT '{}',
  tarea_propuesta  jsonb,
  version          smallint NOT NULL DEFAULT 1,
  editada_por_terapeuta boolean NOT NULL DEFAULT false,
  nivel            nivel_lectura NOT NULL DEFAULT 'basico',
  estado           estado_revision NOT NULL DEFAULT 'pendiente',
  creada_en        timestamptz NOT NULL DEFAULT now(),
  aprobada_por     uuid REFERENCES usuario(id),
  aprobada_en      timestamptz,
  leida_por_familia boolean NOT NULL DEFAULT false,
  CHECK ((estado = 'aprobada') = (aprobada_por IS NOT NULL)),
  CHECK (periodo_desde <= periodo_hasta)
);

-- Orientación para el aula: versión sin diagnósticos ni medicación para el docente.
CREATE TABLE orientacion_aula (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id       uuid NOT NULL REFERENCES plan_terapeutico(id) ON DELETE RESTRICT,
  docente_id    uuid NOT NULL REFERENCES usuario(id) ON DELETE RESTRICT,
  propuesta_id  uuid REFERENCES propuesta(id),
  titulo        text NOT NULL,
  descripcion   text NOT NULL,
  que_observar  text NOT NULL,
  duracion_min  smallint CHECK (duracion_min > 0),
  estado        estado_revision NOT NULL DEFAULT 'pendiente',
  version       smallint NOT NULL DEFAULT 1,
  creada_en     timestamptz NOT NULL DEFAULT now(),
  aprobada_por  uuid REFERENCES usuario(id),
  aprobada_en   timestamptz,
  vista_por_docente boolean NOT NULL DEFAULT false
);

-- Tarea para la casa: nace de una estrategia aprobada y nunca dura más de 15 minutos (RNF08).
CREATE TABLE tarea_hogar (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  estrategia_id   uuid NOT NULL REFERENCES estrategia(id) ON DELETE RESTRICT,
  titulo          text NOT NULL,
  momento         text NOT NULL,
  proposito       text NOT NULL,
  duracion_min    smallint NOT NULL CHECK (duracion_min BETWEEN 1 AND 15),
  materiales      text[] NOT NULL DEFAULT '{}',
  pasos           text[] NOT NULL DEFAULT '{}',
  dias_por_semana smallint NOT NULL CHECK (dias_por_semana BETWEEN 1 AND 7),
  dias_semana     smallint[] NOT NULL,
  terminos_glosario text[] NOT NULL DEFAULT '{}',
  icono           text NOT NULL CHECK (icono IN ('movimiento', 'imagenes', 'rutina')),
  aprobada_por    uuid NOT NULL REFERENCES usuario(id),
  aprobada_en     timestamptz NOT NULL,
  activa          boolean NOT NULL DEFAULT true
);

CREATE TABLE registro_hogar (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tarea_id            uuid NOT NULL REFERENCES tarea_hogar(id) ON DELETE RESTRICT,
  autor_id            uuid NOT NULL REFERENCES usuario(id) ON DELETE RESTRICT,
  fecha               date NOT NULL,
  resultado           resultado_tarea NOT NULL,
  observacion         text CHECK (char_length(observacion) <= 280),
  creado_en           timestamptz NOT NULL DEFAULT now(),
  visto_por_terapeuta boolean NOT NULL DEFAULT false,
  UNIQUE (tarea_id, fecha)                     -- un resultado por tarea y día
);

-- Aviso del Orquestador o de la familia para la terapeuta.
CREATE TABLE alerta (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id      uuid NOT NULL REFERENCES plan_terapeutico(id) ON DELETE RESTRICT,
  registro_id  uuid REFERENCES registro(id),  -- 0..1: la indicación que la originó
  origen       origen_alerta NOT NULL,
  titulo       text NOT NULL,
  detalle      text NOT NULL,
  urgente      boolean NOT NULL DEFAULT false,
  conflicto    jsonb,
  creada_en    timestamptz NOT NULL DEFAULT now(),
  revisada_en  timestamptz,
  revisada_por uuid REFERENCES usuario(id),
  resolucion   text
);

-- ---------- Documentos (los vectores van en 003_vectores.sql, si pgvector está disponible) ----------

CREATE TABLE documento (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nino_id     uuid NOT NULL REFERENCES nino(id) ON DELETE RESTRICT,
  ruta_objeto text NOT NULL,                    -- PDF cifrado en almacenamiento de objetos
  metadatos   jsonb NOT NULL DEFAULT '{}'::jsonb,
  estado      text NOT NULL DEFAULT 'subido' CHECK (estado IN ('subido', 'fragmentado', 'vectorizado', 'error')),
  subido_por  uuid NOT NULL REFERENCES usuario(id),
  subido_en   timestamptz NOT NULL DEFAULT now()
);

-- ---------- Auditoría: solo inserción ----------

CREATE TABLE auditoria (
  id          bigserial PRIMARY KEY,
  actor_id    uuid REFERENCES usuario(id),     -- nulo: sistema o intento sin cuenta
  actor_tipo  text NOT NULL DEFAULT 'usuario' CHECK (actor_tipo IN ('usuario', 'agente', 'sistema')),
  accion      text NOT NULL,                   -- "auth.login", "consentimiento.revocar", "acceso.denegado"…
  nino_id     uuid REFERENCES nino(id),
  recurso     text,
  detalle     jsonb NOT NULL DEFAULT '{}'::jsonb,  -- nunca diagnósticos, medicación, claves ni tokens
  ip          inet,
  creado_en   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auditoria_actor ON auditoria (actor_id, creado_en DESC);
CREATE INDEX auditoria_nino ON auditoria (nino_id, creado_en DESC);

CREATE FUNCTION auditoria_solo_insercion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'auditoria es de solo inserción';
END $$;

CREATE TRIGGER auditoria_inmutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON auditoria
  FOR EACH STATEMENT EXECUTE FUNCTION auditoria_solo_insercion();
