#!/usr/bin/env bash
# Moves a Compose PostgreSQL volume from postgres:15-alpine to the pgvector image by dump and restore. The two images
# use different C libraries (musl, glibc) that sort text differently, so the data directory must not be reused.
#
#   BACKUP_DIR=<directory> KNOWLEDGE_DB_PASSWORD=<password> pgvector-move.sh <project> [source_volume]
#
# source_volume defaults to <project>_postgres_data and the new volume is <project>_pgdata_pgv. No container may be
# using the source volume. Both servers run without a network. The source volume is kept; the dumps stay in
# BACKUP_DIR. See docs/runbooks/pgvector-move.md.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../.." && pwd)"

die() {
    echo "pgvector-move: $*" >&2
    exit 1
}

[[ $# -ge 1 && $# -le 2 ]] || die "usage: pgvector-move.sh <project> [source_volume]"
project="$1"
source_volume="${2:-${project}_postgres_data}"
target_volume="${project}_pgdata_pgv"
user="${PGMOVE_USER:-freelancer_user}"
database="${PGMOVE_DB:-freelancer_db}"
old_image=postgres:15-alpine
new_image="$(grep -o 'pgvector/pgvector:[^ ]*' "$repo/docker/docker-compose.yml")"
old="$project-pgmove-old"
new="$project-pgmove-new"

[[ -n "${BACKUP_DIR:-}" ]] || die "set BACKUP_DIR to a directory outside Docker volumes"
[[ -n "${KNOWLEDGE_DB_PASSWORD:-}" ]] || die "set KNOWLEDGE_DB_PASSWORD for the knowledge_service role"
export KNOWLEDGE_DB_PASSWORD
docker volume inspect "$source_volume" >/dev/null 2>&1 || die "volume $source_volume does not exist"
! docker volume inspect "$target_volume" >/dev/null 2>&1 \
    || die "volume $target_volume already exists; check what it holds and remove it before retrying"
users="$(docker ps -q --filter "volume=$source_volume")"
[[ -z "$users" ]] || die "volume $source_volume is in use; stop the stack first"
docker run --rm --network none -v "$source_volume:/data:ro" "$old_image" test -f /data/PG_VERSION \
    || die "volume $source_volume holds no PostgreSQL 15 data directory"

umask 077
run_dir="$BACKUP_DIR/pgvector-move-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$BACKUP_DIR"
mkdir "$run_dir"

cleanup() {
    # A clean stop matters for the data directories; remove only afterwards.
    for container in "$old" "$new"; do
        docker stop --time 60 "$container" >/dev/null 2>&1 || true
        docker rm -v "$container" >/dev/null 2>&1 || true
    done
}
trap cleanup EXIT

# The image's first start runs a temporary server on the socket only, so readiness is checked over TCP.
wait_ready() {
    for _ in $(seq 1 90); do
        docker exec "$1" pg_isready -q -h 127.0.0.1 -U "$user" 2>/dev/null && return 0
        [[ "$(docker inspect -f '{{.State.Running}}' "$1")" == true ]] || break
        sleep 1
    done
    docker logs --tail 30 "$1" >&2
    die "PostgreSQL in $1 did not become ready"
}

compare() {
    docker exec -i "$1" psql -U "$user" -d "$database" -v ON_ERROR_STOP=1 -At -q -f - <"$here/compare.sql" >"$2"
}

echo "Dumping $source_volume into $run_dir"
docker run -d --name "$old" --network none -v "$source_volume:/var/lib/postgresql/data" "$old_image" >/dev/null
wait_ready "$old"
compare "$old" "$run_dir/compare-before.txt"
docker exec "$old" pg_dumpall -U "$user" >"$run_dir/full.sql"
docker exec "$old" pg_dumpall -U "$user" --globals-only >"$run_dir/globals.sql"
mapfile -t databases < <(docker exec "$old" psql -U "$user" -d postgres -At \
    -c "SELECT datname FROM pg_database WHERE NOT datistemplate ORDER BY datname")
for name in "${databases[@]}"; do
    docker exec "$old" pg_dump -U "$user" -Fc -d "$name" >"$run_dir/$name.dump"
done
docker stop --time 60 "$old" >/dev/null

echo "Restoring into $target_volume"
docker volume create --label "com.docker.compose.project=$project" --label com.docker.compose.volume=pgdata_pgv \
    "$target_volume" >/dev/null
# The superuser password given here only initialises the cluster; the restored globals replace it with the old one.
POSTGRES_PASSWORD="$(head -c 24 /dev/urandom | base64)" docker run -d --name "$new" --network none \
    -v "$target_volume:/var/lib/postgresql/data" -v "$repo/docker/postgres/init:/docker-entrypoint-initdb.d:ro" \
    -e "POSTGRES_DB=$database" -e "POSTGRES_USER=$user" -e POSTGRES_PASSWORD -e KNOWLEDGE_DB_PASSWORD \
    "$new_image" >/dev/null
wait_ready "$new"

# The superuser, and knowledge_service from the init script, already exist: only that error is expected.
docker exec -i "$new" psql -U "$user" -d postgres -q -f - <"$run_dir/globals.sql" 2>"$run_dir/globals.log" >/dev/null
if grep -E '(ERROR|FATAL|invalid command)' "$run_dir/globals.log" | grep -vqE 'ERROR: +role ".*" already exists'; then
    cat "$run_dir/globals.log" >&2
    die "restoring roles failed"
fi
for name in "${databases[@]}"; do
    # postgres is the maintenance database; every other one is recreated so that its own settings and grants return.
    if [[ "$name" == postgres ]]; then
        options=(-d postgres)
    else
        options=(--clean --if-exists --create -d postgres)
    fi
    docker exec -i "$new" pg_restore -U "$user" --exit-on-error "${options[@]}" <"$run_dir/$name.dump"
done
docker exec "$new" vacuumdb -U "$user" --all --analyze --quiet
compare "$new" "$run_dir/compare-after.txt"

diff "$run_dir/compare-before.txt" "$run_dir/compare-after.txt" \
    || die "the new volume differs from the source; do not start the stack on it"
echo "Move verified: $(grep -c . "$run_dir/compare-after.txt") comparison lines identical."
echo "Backups: $run_dir"
