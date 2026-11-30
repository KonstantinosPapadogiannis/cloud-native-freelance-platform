-- Questions a section answers, searched beside its text. They are never shown, and they are read only through
-- their chunk, so its audience and date filter applies to them.
CREATE TABLE knowledge.chunk_question (
    id BIGSERIAL PRIMARY KEY,
    chunk_id BIGINT NOT NULL REFERENCES knowledge.chunk ON DELETE CASCADE,
    body TEXT NOT NULL,
    embedding VECTOR NOT NULL
);

CREATE INDEX idx_knowledge_chunk_question_chunk ON knowledge.chunk_question (chunk_id);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'knowledge_service') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON knowledge.chunk_question TO knowledge_service;
        GRANT USAGE ON SEQUENCE knowledge.chunk_question_id_seq TO knowledge_service;
    END IF;
END
$$;
