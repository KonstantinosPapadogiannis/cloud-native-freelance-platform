-- Registry of published policy versions. Rows are written once by the loader and never updated: the hash pins the
-- text, so a published policy cannot change silently.
CREATE TABLE policy_document (
    id BIGSERIAL PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL
);

CREATE TABLE policy_version (
    id BIGSERIAL PRIMARY KEY,
    document_id BIGINT NOT NULL REFERENCES policy_document,
    version INT NOT NULL,
    effective_from DATE NOT NULL,
    legal_review TEXT NOT NULL,
    change_summary TEXT NOT NULL,
    body TEXT NOT NULL,
    sha256 CHAR(64) NOT NULL,
    loaded_at TIMESTAMPTZ NOT NULL,
    UNIQUE (document_id, version)
);

CREATE TABLE policy_version_audience (
    version_id BIGINT NOT NULL REFERENCES policy_version ON DELETE CASCADE,
    audience TEXT NOT NULL,
    PRIMARY KEY (version_id, audience)
);
