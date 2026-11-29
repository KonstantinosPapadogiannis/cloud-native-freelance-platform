# Moving the database to the pgvector image

The stack moved from `postgres:15-alpine` to `pgvector/pgvector:0.8.7-pg15-bookworm`. The first is built on musl, the second on glibc, and they sort text differently. A text index built by one is wrong under the other, and PostgreSQL does not warn, because the old databases record no collation version. The data therefore moves by dump and restore into a new volume.

| | Before | After |
|---|---|---|
| Image | `postgres:15-alpine` | pinned pgvector image |
| Volume | `<project>_postgres_data` | `<project>_pgdata_pgv` |

A fresh installation needs none of this. An existing one must move **before** the new compose file is started, otherwise the stack comes up on an empty database. The old volume is never changed to the new image and is not removed.

## Files

| File | Purpose |
|---|---|
| `scripts/db/pgvector-move.sh` | dumps the old volume, restores into the new one, compares |
| `scripts/db/compare.sql` | locale, row count per `public` table, sequence values, large objects |
| `scripts/db/pgvector-rollback.sh` | returns the stack to the old volume and the previous backend image |
| `scripts/db/compose.pg15-rollback.yml` | the override the rollback applies |
| `scripts/db/compose.drill.yml` | runs a second stack beside the real one |
| `scripts/db/test-pgvector-move.sh` | tests both scripts on throwaway volumes |

## Move

Run from the repository root. Define the compose command once, with the same project name, env file and override files that the installation already uses:

```bash
compose=(docker compose -p <project> --env-file <env file> -f docker/docker-compose.yml)
```

1. Put `KNOWLEDGE_DB_PASSWORD` in the env file.
2. Keep the backend that works on the old database: `docker tag <project>-backend:latest <project>-backend:pre-pgvector`. Do this before building anything.
3. Build while the old stack still serves: `"${compose[@]}" build backend frontend`.
4. Stop everything that writes to the database, then the database: `"${compose[@]}" stop frontend backend postgres`.
5. Move:
   ```bash
   KNOWLEDGE_DB_PASSWORD=<password> BACKUP_DIR=<directory outside the repository> scripts/db/pgvector-move.sh <project>
   ```
   It refuses to run if the old volume is in use or the new one exists. It succeeds only when the comparison before and after is identical. `full.sql` (`pg_dumpall`), `globals.sql` and one `.dump` per database stay in the backup directory; they hold password hashes and personal data.
6. Start: `"${compose[@]}" up -d --no-build postgres backend frontend`.
7. Check: sign in, open the public talent page and the admin users page, and confirm that the backend log reports Flyway at version 18 or later.

If step 5 fails, the old volume is untouched. Start the previous release again, or remove the new volume (`docker volume rm <project>_pgdata_pgv`) and retry after fixing the cause.

**A checkout that still mounts `postgres_data` brings the stack back on the old volume**, with the data as it was at the move. Until every branch in use has the new compose file, start the stack only from one that does.

## Rollback

```bash
scripts/db/pgvector-rollback.sh <project> -- --env-file <env file> -f docker/docker-compose.yml
```

It starts `postgres:15-alpine` on `<project>_postgres_data` with `<project>-backend:pre-pgvector`. **Everything written after the move is missing** from the old volume; to keep it, dump the new database first. Until the move is repeated, every `docker compose up` needs `-f scripts/db/compose.pg15-rollback.yml` with `PG15_VOLUME` and `PG15_BACKEND_IMAGE` set. To move again, remove `<project>_pgdata_pgv` and repeat the steps.

## Drill

Copy the running database without stopping it. `pg_basebackup` produces a consistent copy through the server:

```bash
docker volume create <project>_pgdata_drill
docker exec <postgres container> pg_basebackup -U freelancer_user -D - -Ft -X fetch --checkpoint=fast \
  | docker run --rm -i --network none -v <project>_pgdata_drill:/data postgres:15-alpine tar -x -C /data
KNOWLEDGE_DB_PASSWORD=<password> BACKUP_DIR=<directory> \
  scripts/db/pgvector-move.sh <project>-drill <project>_pgdata_drill
```

Then run the second stack on its own network, with the frontend on <http://localhost:3110> only:

```bash
export COMPOSE_PROJECT_NAME=<project>-drill
drill=(docker compose -p "$COMPOSE_PROJECT_NAME" --env-file <env file>
       -f docker/docker-compose.yml -f scripts/db/compose.drill.yml)
"${drill[@]}" up -d --build postgres backend frontend minio mailhog
PG15_BACKEND_IMAGE=<project>-backend:pre-pgvector scripts/db/pgvector-rollback.sh \
  <project>-drill <project>_pgdata_drill -- --env-file <env file> -f docker/docker-compose.yml \
  -f scripts/db/compose.drill.yml
```

The drill's file storage starts empty, so uploaded images and CVs do not load. Afterwards: `"${drill[@]}" down -v`, then `docker volume rm <project>_pgdata_drill`.

### Drill of 2026-11-29

- Move on a copy of the local database (PostgreSQL 15.20, 27 tables, 15 sequences): 44 comparison lines, identical, and identical to the running database.
- The backend of this branch applied migration 18 on the new volume; `vector` 0.8.7 and the `knowledge_service` role were present.
- Rollback to the copy: `postgres:15-alpine` with the previous backend image, administrator sign-in, five pages opened without page errors or 5xx responses. The only difference from the pre-move comparison was one new session row from that sign-in.

### Move of the local installation, 2026-11-29

44 comparison lines identical; the backend applied migration 18 on the new volume; administrator sign-in, the public talent page and the admin users page worked. `postgres_data` is kept.

## Collation audit

Every ordering on a text column in `src/main/java`:

| Query | Text column | Screens |
|---|---|---|
| `CategoryRepository.findAllByOrderByNameAsc` | `categories.name` | home page, talent filter, freelancer profile editor |
| `FreelancerProfileRepository.search` | `freelancer_profiles.display_name`, after the average rating | talent listing (`/talent`) |
| `ApplicationRepository.findByClient` | `applications.application_status`, after a `CASE` | client applications |

All other orderings use timestamps, numbers or booleans. `ProfileMapper` and `ChatService` sort in Java, which the database image does not affect. Queries without a complete ordering (for example `UserRepository`, by `isVerified` only) leave ties to the physical row order.

The two images sort the same values like this:

| Image | Order |
|---|---|
| alpine (musl, by code point) | Banana, E2E 10, E2E 2, E2E-10, Zeta, apple, marketing, Άλφα, Έργο, Αθήνα, Βόλος, Ωμέγα, αθήνα |
| pgvector (glibc, `en_US.utf8`) | apple, Banana, E2E 10, E2E-10, E2E 2, marketing, Zeta, αθήνα, Αθήνα, Άλφα, Βόλος, Έργο, Ωμέγα |

On the drill database the three queries returned the same 65 rows in the same order under both images, and the talent and admin users pages looked the same. A change appears once names start with lowercase or accented letters; the new order is the dictionary order.
