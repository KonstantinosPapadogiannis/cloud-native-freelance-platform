#!/usr/bin/env bash
# Creates the database role of the knowledge service. The postgres image runs this once, on an empty volume, before
# Flyway creates the knowledge schema. On a database that already exists, run it by hand; it is safe to repeat:
#   docker compose -f docker/docker-compose.yml exec postgres /docker-entrypoint-initdb.d/10-knowledge-role.sh
# An existing role keeps its password.
set -euo pipefail

if [[ -z "${KNOWLEDGE_DB_PASSWORD:-}" ]]; then
    echo "KNOWLEDGE_DB_PASSWORD is empty: the knowledge_service role was not created." >&2
    exit 1
fi

# \getenv keeps the password out of the process arguments.
psql --set ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "${POSTGRES_DB:-$POSTGRES_USER}" <<'SQL'
\getenv password KNOWLEDGE_DB_PASSWORD
SELECT format('CREATE ROLE knowledge_service LOGIN PASSWORD %L', :'password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'knowledge_service')
\gexec

-- The same grants as V18__knowledge_schema.sql, for a database that was migrated before the role existed.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'knowledge') THEN
        GRANT USAGE ON SCHEMA knowledge TO knowledge_service;
        GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA knowledge TO knowledge_service;
        GRANT USAGE ON ALL SEQUENCES IN SCHEMA knowledge TO knowledge_service;
    END IF;
END
$$;
SQL
