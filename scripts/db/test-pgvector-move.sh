#!/usr/bin/env bash
# Tests pgvector-move.sh and pgvector-rollback.sh on throwaway volumes. Needs Docker; touches only objects whose name
# starts with the generated project name.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
project="pgvtest-$$"
source_volume="${project}_postgres_data"
target_volume="${project}_pgdata_pgv"
old_image=postgres:15-alpine
new_image="$(grep -o 'pgvector/pgvector:[^ ]*' "$repo/docker/docker-compose.yml")"
backups="$(mktemp -d)"
log="$backups/last-command.log"

cleanup() {
    local ids
    ids="$(docker ps -aq --filter "name=$project")"
    [[ -z "$ids" ]] || docker rm -fv $ids >/dev/null
    for volume in $(docker volume ls -q --filter "name=$project"); do docker volume rm "$volume" >/dev/null; done
    docker network rm "${project}_network" >/dev/null 2>&1 || true
    rm -rf "$backups"
}
trap cleanup EXIT

fail() {
    echo "FAIL: $1" >&2
    [[ ! -f "$log" ]] || tail -30 "$log" >&2
    exit 1
}

wait_ready() {
    for _ in $(seq 1 60); do
        docker exec "$1" pg_isready -q -h 127.0.0.1 -U freelancer_user 2>/dev/null && return 0
        sleep 1
    done
    fail "$1 never became ready"
}

# start <name> <volume> <image>
start() {
    docker run -d --name "$1" --network none -v "$2:/var/lib/postgresql/data" -e POSTGRES_DB=freelancer_db \
        -e POSTGRES_USER=freelancer_user -e POSTGRES_PASSWORD=s3cret "$3" >/dev/null
    wait_ready "$1"
}

stop() { docker stop "$1" >/dev/null && docker rm "$1" >/dev/null; }

sql() { docker exec -i "$1" psql -U freelancer_user -d freelancer_db -v ON_ERROR_STOP=1 -Atq -c "$2"; }

move() { BACKUP_DIR="$backups" "$here/pgvector-move.sh" "$@" >"$log" 2>&1; }

expect_refusal() {
    local reason="$1"
    shift
    if "$@"; then fail "expected a refusal: $reason"; fi
    grep -qi -- "$reason" "$log" || fail "refused, but the message does not mention '$reason'"
}

echo "seed a postgres:15-alpine volume"
docker volume create "$source_volume" >/dev/null
start "$project-seed" "$source_volume" "$old_image"
docker exec -i "$project-seed" psql -U freelancer_user -d freelancer_db -v ON_ERROR_STOP=1 -q <<'SQL'
CREATE TABLE categories (id serial PRIMARY KEY, name text NOT NULL UNIQUE);
INSERT INTO categories (name) VALUES ('Σχεδίαση'), ('Ανάπτυξη'), ('marketing');
CREATE TABLE "Empty Table" (id integer);
CREATE SEQUENCE never_used;
CREATE ROLE reporting LOGIN PASSWORD 'report-pass';
GRANT SELECT ON categories TO reporting;
ALTER DATABASE freelancer_db SET statement_timeout = '45s';
SQL
old_hash="$(sql "$project-seed" "SELECT rolpassword FROM pg_authid WHERE rolname = 'freelancer_user'")"

echo "refuses without KNOWLEDGE_DB_PASSWORD"
stop "$project-seed"
KNOWLEDGE_DB_PASSWORD='' expect_refusal KNOWLEDGE_DB_PASSWORD move "$project"
export KNOWLEDGE_DB_PASSWORD='knowledge-pass'

echo "refuses while a container uses the source volume"
start "$project-busy" "$source_volume" "$old_image"
expect_refusal "in use" move "$project"
stop "$project-busy"

echo "refuses a volume that holds no database"
docker volume create "${project}_blank" >/dev/null
expect_refusal "no PostgreSQL" move "$project" "${project}_blank"
! docker volume inspect "$target_volume" >/dev/null 2>&1 || fail "a refused run created the target volume"

echo "moves the data"
move "$project" || fail "move failed"
run_dir="$(find "$backups" -mindepth 1 -maxdepth 1 -type d | head -1)"
for file in full.sql globals.sql freelancer_db.dump compare-before.txt compare-after.txt; do
    [[ -s "$run_dir/$file" ]] || fail "missing backup file $file"
    [[ "$(stat -c %a "$run_dir/$file")" == 600 ]] || fail "$file is readable by others"
done
diff "$run_dir/compare-before.txt" "$run_dir/compare-after.txt" || fail "comparison differs"
for line in 'rows:categories|3' 'rows:Empty Table|0' 'sequence:categories_id_seq|3' 'sequence:never_used|unused' \
    'database:freelancer_db|en_US.utf8|en_US.utf8'; do
    grep -qxF -- "$line" "$run_dir/compare-after.txt" || fail "comparison lacks '$line'"
done
[[ -z "$(docker ps -aq --filter "name=$project")" ]] || fail "temporary containers were left behind"
[[ "$(docker volume inspect "$target_volume" -f '{{index .Labels "com.docker.compose.volume"}}')" == pgdata_pgv ]] \
    || fail "target volume lacks the compose label"

start "$project-check" "$target_volume" "$new_image"
[[ "$(sql "$project-check" "SELECT count(*) FROM categories")" == 3 ]] || fail "rows missing on the new volume"
[[ "$(sql "$project-check" "SELECT rolpassword FROM pg_authid WHERE rolname = 'freelancer_user'")" == "$old_hash" ]] \
    || fail "the owner password changed"
[[ "$(sql "$project-check" "SELECT string_agg(rolname, ',' ORDER BY rolname) FROM pg_roles
    WHERE rolname IN ('knowledge_service', 'reporting')")" == knowledge_service,reporting ]] || fail "roles missing"
[[ "$(sql "$project-check" "SELECT has_table_privilege('reporting', 'categories', 'SELECT')")" == t ]] || fail "grant lost"
[[ "$(sql "$project-check" "SHOW statement_timeout")" == 45s ]] || fail "database setting lost"
sql "$project-check" "CREATE EXTENSION vector" || fail "pgvector is not available"
stop "$project-check"

echo "refuses to overwrite the target volume"
expect_refusal "already exists" move "$project"

echo "the source volume is unchanged"
start "$project-source" "$source_volume" "$old_image"
[[ "$(sql "$project-source" "SELECT count(*) FROM categories")" == 3 ]] || fail "source rows changed"
[[ "$(sql "$project-source" "SELECT count(*) FROM pg_roles WHERE rolname = 'knowledge_service'")" == 0 ]] \
    || fail "the move wrote to the source"
stop "$project-source"

echo "rolls the stack back to the old volume"
export COMPOSE_PROJECT_NAME="$project" POSTGRES_PASSWORD=s3cret JWT_SECRET=unused
compose_files=(-f "$repo/docker/docker-compose.yml" -f "$here/compose.drill.yml")
docker compose -p "$project" "${compose_files[@]}" up -d postgres >"$log" 2>&1 || fail "compose up failed"
postgres="$(docker compose -p "$project" "${compose_files[@]}" ps -q postgres)"
wait_ready "$postgres"
sql "$postgres" "INSERT INTO categories (name) VALUES ('only on the new volume')"

rollback() { ROLLBACK_SERVICES=postgres "$here/pgvector-rollback.sh" "$@" >"$log" 2>&1; }
PG15_BACKEND_IMAGE="$project-missing:none" expect_refusal "backend image" \
    rollback "$project" -- "${compose_files[@]}"
PG15_BACKEND_IMAGE="$old_image" rollback "$project" -- "${compose_files[@]}" || fail "rollback failed"
postgres="$(docker compose -p "$project" "${compose_files[@]}" ps -q postgres)"
[[ "$(docker inspect "$postgres" -f '{{.Config.Image}}')" == "$old_image" ]] || fail "wrong image after rollback"
[[ "$(docker inspect "$postgres" -f '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}}{{end}}{{end}}')" \
    == "$source_volume" ]] || fail "wrong volume after rollback"
wait_ready "$postgres"
[[ "$(sql "$postgres" "SELECT count(*) FROM categories")" == 3 ]] || fail "unexpected rows after rollback"
docker volume inspect "$target_volume" >/dev/null || fail "rollback removed the new volume"

echo "PASS"
