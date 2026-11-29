#!/usr/bin/env bash
# Puts a stack back on the volume it used before pgvector-move.sh, with postgres:15-alpine and the backend image
# tagged before the move (a newer backend needs pgvector). Nothing is deleted; the new volume stays.
#
#   pgvector-rollback.sh <project> [old_volume] -- <docker compose file and env options>
#
# Writes made after the move are not on the old volume. PG15_BACKEND_IMAGE defaults to <project>-backend:pre-pgvector;
# ROLLBACK_SERVICES limits the services started (default: all).
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

die() {
    echo "pgvector-rollback: $*" >&2
    exit 1
}

usage="usage: pgvector-rollback.sh <project> [old_volume] -- <compose options>"
[[ $# -ge 2 ]] || die "$usage"
project="$1"
shift
old_volume="${project}_postgres_data"
if [[ "$1" != -- ]]; then
    old_volume="$1"
    shift
fi
[[ "${1:-}" == -- && $# -ge 2 ]] || die "$usage"
shift

export PG15_VOLUME="$old_volume"
export PG15_BACKEND_IMAGE="${PG15_BACKEND_IMAGE:-${project}-backend:pre-pgvector}"
docker volume inspect "$PG15_VOLUME" >/dev/null 2>&1 || die "volume $PG15_VOLUME does not exist"
docker image inspect "$PG15_BACKEND_IMAGE" >/dev/null 2>&1 \
    || die "backend image $PG15_BACKEND_IMAGE does not exist"

read -ra services <<<"${ROLLBACK_SERVICES:-}"
docker compose -p "$project" "$@" -f "$here/compose.pg15-rollback.yml" up -d --no-build "${services[@]}"

echo "Stack $project runs postgres:15-alpine on $PG15_VOLUME."
echo "Until the move is repeated, pass -f $here/compose.pg15-rollback.yml and the PG15_* variables on every"
echo "'docker compose up', or the stack returns to the new volume."
