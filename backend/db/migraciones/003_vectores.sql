-- NeuroRed · Fragmentos de documentos con su vector (búsqueda semántica de los agentes, RAG).
-- Requiere la extensión pgvector. Si el servidor no la tiene instalada, la migración se omite con
-- un aviso y el resto del sistema funciona igual (los agentes del Sprint 2 la necesitan).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'vector') THEN
    RAISE NOTICE 'pgvector no está instalado: se omite la tabla fragmento.';
    RETURN;
  END IF;

  CREATE EXTENSION IF NOT EXISTS vector;

  CREATE TABLE fragmento (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    documento_id uuid NOT NULL REFERENCES documento(id) ON DELETE CASCADE,
    nino_id      uuid NOT NULL REFERENCES nino(id) ON DELETE RESTRICT,
    orden        integer NOT NULL,
    texto        text NOT NULL,
    embedding    vector(1536) NOT NULL,
    UNIQUE (documento_id, orden)
  );
  CREATE INDEX fragmento_embedding ON fragmento USING hnsw (embedding vector_cosine_ops);

  ALTER TABLE fragmento ENABLE ROW LEVEL SECURITY;
  CREATE POLICY fragmento_acceso ON fragmento
    USING (nr_puede_ver_nino(nino_id)) WITH CHECK (nr_puede_ver_nino(nino_id));
  GRANT SELECT, INSERT, UPDATE, DELETE ON fragmento TO neurored_app;
END $$;
