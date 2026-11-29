#!/usr/bin/env bash
# Runs ErgoHub with the assistant answering through your own Claude Code login (no API key):
# the app in Docker, the MCP server and the assistant on this machine. Linux only.
# Usage: assistant/claude-code/start.sh    (Ctrl+C stops the MCP server and the assistant)
set -euo pipefail

repo="$(cd "$(dirname "$0")/../.." && pwd)"
mcp_dir="${ERGOHUB_MCP_DIR:-$repo/../ergohub-mcp}"
api_url="${ERGOHUB_API_URL:-http://localhost:8080}"
mcp_port="${MCP_PORT:-8765}"
env_file="$repo/docker/.env"
export ERGOHUB_ASSISTANT_RUN="${ERGOHUB_ASSISTANT_RUN:-$HOME/.ergohub-assistant}"

fail() { echo "error: $*" >&2; exit 1; }

[ "$(uname -s)" = Linux ] || fail "this script supports Linux only"
socket="$ERGOHUB_ASSISTANT_RUN/assistant.sock"
[ "${#socket}" -le 107 ] || fail "socket path is longer than 107 characters; set ERGOHUB_ASSISTANT_RUN to a shorter directory"
for tool in docker openssl curl python3 claude; do
  command -v "$tool" >/dev/null || fail "'$tool' is not installed or not on PATH"
done
docker info >/dev/null 2>&1 || fail "Docker is not running, or your user may not use it"
docker compose version >/dev/null 2>&1 || fail "the Docker Compose plugin is missing"
python3 -c 'import sys; sys.exit(sys.version_info < (3, 11))' || fail "Python 3.11 or newer is required"
claude auth status >/dev/null 2>&1 || fail "Claude Code is not signed in: run 'claude auth login' first"
[ -f "$mcp_dir/pyproject.toml" ] || fail "MCP server not found at $mcp_dir
  git clone https://github.com/KonstantinosPapadogiannis/ergohub-mcp.git $mcp_dir"
if (exec 3<>"/dev/tcp/127.0.0.1/$mcp_port") 2>/dev/null; then
  fail "port $mcp_port is already in use; set MCP_PORT to a free one"
fi

# Secrets: generated once, kept in docker/.env (ignored by git).
touch "$env_file"
chmod 600 "$env_file"
ensure_secret() {
  grep -qE "^$1=.+" "$env_file" && return 0
  sed -i "/^$1=/d" "$env_file"
  [ -z "$(tail -c1 "$env_file")" ] || echo >>"$env_file"
  echo "$1=$(openssl rand -hex 32)" >>"$env_file"
  echo "added $1 to docker/.env"
}
ensure_secret JWT_SECRET
ensure_secret ASSISTANT_INTERNAL_KEY
ASSISTANT_INTERNAL_KEY="$(grep -E '^ASSISTANT_INTERNAL_KEY=' "$env_file" | tail -1 | cut -d= -f2-)"

echo "== Python environments"
install() { # <project directory>
  [ -x "$1/.venv/bin/pip" ] || python3 -m venv "$1/.venv" \
    || fail "cannot create a virtual environment (on Debian/Ubuntu: sudo apt install python3-venv)"
  "$1/.venv/bin/pip" install --quiet --disable-pip-version-check -e "$1"
}
install "$mcp_dir"
install "$repo/assistant"

echo "== Containers (the first build takes several minutes)"
mkdir -p "$ERGOHUB_ASSISTANT_RUN"
compose=(docker compose -f "$repo/docker/docker-compose.yml" -f "$repo/assistant/claude-code/compose.yml")
# Optional extra override, for example to move ports that are already taken.
[ -z "${ERGOHUB_COMPOSE_EXTRA:-}" ] || compose+=(-f "$ERGOHUB_COMPOSE_EXTRA")
"${compose[@]}" up -d --build

echo "== Waiting for the API at $api_url"
for _ in $(seq 120); do
  curl -sf -o /dev/null --max-time 2 "$api_url/api/public/stats" && break
  sleep 2
done
curl -sf -o /dev/null --max-time 2 "$api_url/api/public/stats" \
  || fail "the API did not answer; see: docker compose -f docker/docker-compose.yml logs backend"

echo "== MCP server on 127.0.0.1:$mcp_port (log: $ERGOHUB_ASSISTANT_RUN/mcp.log)"
# No account in its environment: every call must carry the signed-in user's token.
env -u ERGOHUB_USERNAME -u ERGOHUB_PASSWORD -u MCP_ALLOWED_HOSTS ERGOHUB_API_URL="$api_url" \
  "$mcp_dir/.venv/bin/ergohub-mcp" --http --host 127.0.0.1 --port "$mcp_port" --path /mcp \
  >"$ERGOHUB_ASSISTANT_RUN/mcp.log" 2>&1 &
mcp_pid=$!
trap 'kill "$mcp_pid" 2>/dev/null || true' EXIT
sleep 2
kill -0 "$mcp_pid" 2>/dev/null || fail "the MCP server stopped; see $ERGOHUB_ASSISTANT_RUN/mcp.log"

echo "== Assistant ready after the next lines. Keep this terminal open."
cd "$repo/assistant"
BRAIN=claude-cli ERGOHUB_API_URL="$api_url" MCP_URL="http://127.0.0.1:$mcp_port/mcp" \
  ASSISTANT_INTERNAL_KEY="$ASSISTANT_INTERNAL_KEY" \
  .venv/bin/python -m uvicorn app.main:build_default_app --factory --uds "$socket"
