# Docker

Container definitions and the Compose stack for ErgoHub. For a step-by-step first run, including how to create the administrator account, see the [main README](../README.md#getting-started).

## Files

| File | Purpose |
|---|---|
| `docker-compose.yml` | The local stack, plus the optional `assistant`, `knowledge` and `ci` profiles |
| `Dockerfile.backend` | Multi-stage build of the API (Maven on JDK 21, runtime on a JRE 21 image) |
| `Dockerfile.frontend` | Builds the React application and serves it with nginx |
| `Dockerfile.backend.minikube`, `Dockerfile.frontend.minikube` | Variants used by the Minikube pipelines |
| `postgres/init/10-knowledge-role.sh` | Creates the database role of the knowledge service |
| `nginx.conf` | Serves the application and proxies the API, the chat WebSocket and the assistant stream |
| `Dockerfile.jenkins`, `docker-compose-jenkins.yml` | A local Jenkins controller with Docker, Ansible and kubectl |
| `entrypoint.sh`, `setup-ansible-jenkins.sh` | Helper scripts for the Jenkins container |

## Services

| Service | Host port | Notes |
|---|---|---|
| `frontend` | 3000 | The application |
| `backend` | 8080 | REST API under `/api` |
| `postgres` | 5433 | PostgreSQL 15 with pgvector, data in a named volume |
| `minio` | 9002 (API), 9003 (console) | Storage for CVs and images, using the `pgsty/minio` build |
| `mailhog` | 8031 (SMTP), 8032 (web) | Captures outgoing e-mail |
| `ergohub-mcp`, `assistant` | not published | Profile `assistant` |
| `knowledge` | not published | Profile `knowledge`, limited to 3 GB of memory |
| `jenkins` | 8081, 50000 | Profile `ci` |

## Commands

Run these from the repository root. `docker/.env` must define `JWT_SECRET`.

```bash
docker compose -f docker/docker-compose.yml up -d --build          # start or rebuild
docker compose -f docker/docker-compose.yml logs -f backend        # follow the API log
docker compose -f docker/docker-compose.yml --profile ci up -d     # include Jenkins
docker compose -f docker/docker-compose.yml down                   # stop, keep data
```

## Notes

- `KNOWLEDGE_DB_PASSWORD` in `docker/.env` is the password of the `knowledge_service` database role, which reaches only the `knowledge` schema. It defaults to a placeholder. The role is created when the database volume is empty; to add it to an existing database, run `docker compose -f docker/docker-compose.yml exec postgres /docker-entrypoint-initdb.d/10-knowledge-role.sh`. Changing the variable later does not change the password of an existing role.
- A volume created by the earlier `postgres:15-alpine` image must be moved with a dump and restore, not reused: the two images sort text differently. Compose now mounts a new volume, so move the data first: [pgvector move](../docs/runbooks/pgvector-move.md).
- The `knowledge` profile builds the search service of the assistant corpus from `knowledge/`. The first build downloads about 2 GB of model weights, pinned in `knowledge/models.lock`; at run time the service makes no outbound calls. Its `/v1` routes need `KNOWLEDGE_SERVICE_KEY` and reject every request while it is unset. The backend sends it the corpus at startup, and again on `POST /api/admin/knowledge/reindex`, when `KNOWLEDGE_ENABLED=true`; both services must have the same key.
- The `assistant` profile builds the MCP server from `../../ergohub-mcp`, the separate repository [ergohub-mcp](https://github.com/KonstantinosPapadogiannis/ergohub-mcp) cloned next to this one. It also needs `ANTHROPIC_API_KEY` and `ASSISTANT_INTERNAL_KEY`.
- Sign-in with Google, GitHub or Microsoft is off until `docker/.env` defines `OAUTH_GOOGLE_CLIENT_ID` and `OAUTH_GOOGLE_CLIENT_SECRET` (likewise `OAUTH_GITHUB_*`, `OAUTH_MICROSOFT_*`). Register `<APP_BASE_URL>/api/oauth/<provider>/callback` as the redirect URI with each provider.
- The Jenkins container runs privileged and mounts the host Docker socket, which gives it full control of the host. Use it only on a machine you trust.
- The default passwords are placeholders for local development.
