-- Search index of the assistant corpus. Everything here is derived from the policy registry, the help articles and
-- the capability catalogue, so the whole schema can be rebuilt at any time.
CREATE EXTENSION IF NOT EXISTS vector;

CREATE SCHEMA knowledge;

CREATE TABLE knowledge.build (
    id BIGSERIAL PRIMARY KEY,
    model TEXT NOT NULL,
    dimension INT NOT NULL,
    corpus_hash TEXT NOT NULL,
    status TEXT CHECK (status IN ('building', 'active', 'retired', 'failed')),
    created_at TIMESTAMPTZ,
    activated_at TIMESTAMPTZ
);

-- At most one row: switching to a new build is a single UPDATE.
CREATE TABLE knowledge.active_build (
    singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    build_id BIGINT NOT NULL REFERENCES knowledge.build
);

-- The embedding has no fixed dimension, so builds of different models can live side by side.
CREATE TABLE knowledge.chunk (
    id BIGSERIAL PRIMARY KEY,
    build_id BIGINT REFERENCES knowledge.build ON DELETE CASCADE,
    kind TEXT CHECK (kind IN ('policy', 'help', 'capability')),
    ref TEXT,
    clause_id TEXT,
    heading_path TEXT,
    title TEXT,
    url TEXT,
    audiences TEXT[] NOT NULL,
    effective_from DATE NOT NULL,
    effective_to DATE,
    body TEXT NOT NULL,
    tsv_greek TSVECTOR GENERATED ALWAYS AS (
        to_tsvector('greek', coalesce(heading_path, '') || ' ' || body)) STORED,
    tsv_simple TSVECTOR GENERATED ALWAYS AS (
        to_tsvector('simple', coalesce(clause_id, '') || ' ' || coalesce(heading_path, ''))) STORED,
    embedding VECTOR
);

CREATE INDEX idx_knowledge_chunk_build ON knowledge.chunk (build_id);
CREATE INDEX idx_knowledge_chunk_tsv_greek ON knowledge.chunk USING GIN (tsv_greek);
CREATE INDEX idx_knowledge_chunk_tsv_simple ON knowledge.chunk USING GIN (tsv_simple);
CREATE INDEX idx_knowledge_chunk_audiences ON knowledge.chunk USING GIN (audiences);

-- The service role is created outside Flyway, which holds no passwords. Databases without it migrate unchanged.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'knowledge_service') THEN
        GRANT USAGE ON SCHEMA knowledge TO knowledge_service;
        GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA knowledge TO knowledge_service;
        GRANT USAGE ON ALL SEQUENCES IN SCHEMA knowledge TO knowledge_service;
    END IF;
END
$$;
