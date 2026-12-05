# Knowledge, RAG and Recommendations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (owner chose **native** execution). One task per session: at the end of every task tick its checkboxes, commit, and give the owner a paste-ready Greek prompt that opens a new session for the next task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the ErgoHub assistant a cited, versioned, role-scoped source of truth in Greek (policies, capability catalogue, help articles per dashboard), then build retrieval, recommendations and decision support on it, exposed through the MCP server.

**Architecture:** The Spring Boot backend owns users, roles, permissions, the policy registry and every business rule; it decides the caller's audiences and pushes corpus text to a new internal Python service (`knowledge/`) that only chunks, embeds and searches (schema `knowledge` in the same PostgreSQL 15, now with pgvector). The MCP server stays the only gateway for AI clients; its 28 tools and 2 prompts never change.

**Tech Stack:** Java 21, Spring Boot 3.4.1, Flyway, JPA, SnakeYAML (already on the classpath), Testcontainers 1.21.4; PostgreSQL 15 + pgvector 0.8.7; Python 3.11, FastAPI, pydantic-settings, psycopg 3, pgvector-python, onnxruntime, tokenizers, PyYAML, pytest, testcontainers-python; React 19, react-markdown + remark-gfm (already installed), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-29-knowledge-rag-recommendations-design.md` (section 0 lists the approved amendments A1–A12 and owner decisions; they override the sections they name).

## Global Constraints

- The 28 MCP tools and 2 MCP prompts keep name, parameters, output schema and behaviour; their tests pass untouched. The MCP stays the only AI gateway.
- The backend is the only authority for permissions and state. The audience filter is applied inside the database query, never after it.
- No invented data, rules or features (no payments). Every stated rule cites a clause; a clause tagged *enforced* names the test that enforces it.
- Audiences: `PUBLIC`, `SIGNED_IN`, `CLIENT`, `FREELANCER`, `ADMIN`. Visibility (single source `docs/capabilities/audiences.json`): anonymous → `PUBLIC`; CLIENT → `PUBLIC, SIGNED_IN, CLIENT`; FREELANCER → `PUBLIC, SIGNED_IN, FREELANCER`; ADMIN → `PUBLIC, SIGNED_IN, ADMIN`.
- `draft` policy versions are never loaded or served. `published` with future `effective_from` is "upcoming" and excluded from search at today's date.
- Operator name in texts: **ErgoHub**. Legal identity fields are placeholders `{{OPERATOR_LEGAL_NAME}}`, `{{OPERATOR_ADDRESS}}`, `{{OPERATOR_TAX_ID}}`; `CONTACT_EMAIL` comes from configuration.
- Knowledge service: no outbound network calls at run time, model weights pinned by revision and baked into the image, memory limit 3 GB RSS, not published on a host port.
- The platform works with the knowledge service stopped (`knowledge.enabled=false` is the default).
- Image `pgvector/pgvector:0.8.7-pg15-bookworm@sha256:e0b617fffc06dd37323ee99873c7a8683f19f1dce34633670262b0113ce32638` everywhere PostgreSQL runs.
- UI text in Greek, added to `frontend/src/i18n/el.ts`; code, comments, commits in English.
- Every indexed text is Greek; the user manual (`docs/manual/`) is never indexed. Help articles are written per dashboard and contain only what that role needs, no internals.
- Assistant language (A13): impeccable Greek, singular address as in the UI, English IT terms in Latin script only where `assistant/app/glossary_el.json` allows; English only when the user writes in English. Load the `greek-persona` skill before writing any long Greek text.
- Git: branch `redesign` only (check `git branch --show-current` before every commit), Conventional Commits, no AI attribution, no push without the owner's approval. The working tree is shared: run `git status` and `git diff --cached` before each commit and stage only the task's files.
- Flyway numbers below are as of 2026-11-29 (latest `V17__passkeys.sql`); take the next free number at execution time.

## Review Focus

1. A user names another role's screen or function in the question ("πώς εγκρίνω χρήστη;" as FREELANCER) → no chunk outside the caller's audiences is returned; tests in Task 12 (API, uniform 404) and Task 25 (dense, lexical and fused search).
2. The restored database sorts text with glibc instead of musl → lists ordered by a text column change order; Task 4 records every `ORDER BY` on text in repositories and checks those screens on :3010.
3. Knowledge service down or slow when the backend starts → backend starts, every existing page works, reindex answers 503; test in Task 18.
4. Someone edits a published policy file in place → the build fails instead of silently changing a legal text; test in Task 10, startup check in Task 11.
5. A UI label is renamed in `el.ts` or a new screen is added → the corpus check fails until the help article and catalogue are updated; tests in Tasks 7 and 21.

## Decisions taken by the builder (recorded, not owner decisions)

| Topic | Decision | Why |
|---|---|---|
| Vector search | Exact search, no HNSW | A few hundred chunks cost milliseconds; HNSW post-filters and can return fewer rows under the audience filter. Add only if p95 demands it. |
| Embedding column | `vector` without fixed dimension, one build per model, atomic switch | Same mechanism serves model measurement and model changes. |
| Greek lexical search | Own tsquery: stopword list, OR, prefix `:*`, `ts_rank_cd`; second `simple` vector for ids such as `REV-3.2`; no `unaccent` | PG15 `greek` has no stopwords and `websearch_to_tsquery` ANDs every word; the Greek stemmer already folds accents and case. |
| Database move | dump/restore into a new volume, row-count and sequence comparison, old volume kept, rollback drilled first | musl→glibc changes collation and `datcollversion` is NULL, so PostgreSQL would not warn. |
| Roles | `knowledge_service` role created by a bootstrap script with password from env; Flyway only creates extension, schema, tables and conditional grants | `vector` is not a trusted extension; passwords never live in migrations. |
| Schema check | Postgres IT with Flyway on and `ddl-auto=validate` | Production `update` hides missing migrations. |
| MCP guard | Snapshot test of `tools/list` and `prompts/list` in `ergohub-mcp` | Makes the non-negotiable a failing test. |
| Catalogue format | YAML per role area in `docs/capabilities/`, explicit `exclusions.yml` with a reason per line | Readable, parsed by SnakeYAML (Java) and PyYAML (Python) without new frontend dependencies. |
| Corpus checks | One Python checker (`knowledge/corpus/`, pytest) for routes, labels, tool policy, help coverage and audiences, policy format and lock; one Spring IT for endpoints | Endpoints need the Spring context; everything else is file analysis. |
| Policy parsing | Backend reads front matter only and stores the body; clause splitting lives in the Python chunker; the frontend gives each clause heading its id | One clause parser. |
| Phase 1 split | 1α database, 1β catalogue, 1γ registry and pages, 1δ service and ingestion, 1ε texts, 1στ golden set and measurement | Each ends with something checkable. |
| Order of work | OAuth/passkeys, then the open audit items (`docs/superpowers/plans/2026-11-28-audit-closure.md`), then phase 1 | Owner's earlier priority; the B3 answer (admin sees e-mail text or only metadata) feeds `privacy`. |

---

## Roadmap

### Phase 1: foundations (detailed below)

- **Depends on:** OAuth/passkeys and audit closure finished.
- **Database:** pgvector image; `knowledge` schema (`build`, `active_build`, `chunk`); backend `policy_document`, `policy_version`, `policy_version_audience`, `report_chat_access`.
- **Contracts:** `GET /api/public/policies[...]` (Task 12); `POST /api/admin/knowledge/reindex` (Task 18); service `POST /v1/ingest`, `GET /health`, `GET /ready` (Tasks 15–17). No MCP change.
- **Risks:** data loss in the database move; collation-driven order changes; texts that describe unenforced behaviour; help articles exposing internals or another role's functions.
- **Done when:** index builds from a clean database; corpus, enforcement, lock and MCP-snapshot checks pass; policy pages on :3010; model chosen by measurement; MCP tool-choice baseline recorded.
- **Rollback:** database: switch compose back to the old volume and image (drilled in Task 4); everything else: `knowledge.enabled=false` and revert commits; `knowledge` schema can be dropped without touching business data.

### Phase 2: retrieval, API, MCP, citations, evaluation

- **Status (2026-12-05):** built and measured, closed with unmet gates (Recall@5, false abstention, language check, tool choice of the old tools). Plan `2026-12-03-knowledge-rag-phase-2.md`, table in `docs/superpowers/reports/2026-12-04-phase-2-gates.md`.

- **Depends on:** phase 1; owner decision 5 (query log retention).
- **Database:** backend `knowledge_query_log` (user_id nullable, role, redacted query, result ids, scores, outcome, latency, time); daily job nulls `user_id` after 30 days and deletes after the decided limit.
- **Contracts:** backend `POST /api/knowledge/search` `{query, asOf?, routeHint?}` → `{outcome: ok|insufficient_evidence, asOf, results[{kind, slug, version, clauseId, title, text, url, score}]}`, audiences computed from the JWT; `GET /api/knowledge/availability?action=&target=` → `{allowed, reasonCodes[], nextStep, clauseIds[]}` using eligibility functions extracted from `ProjectStateMachine`, `ApplicationService`, `ReviewService`, `ChatThreads` (write paths call the same functions). Service `POST /v1/search` `{query, audiences, asOf, k}`. MCP: new read-only tools `search_knowledge`, `get_policy`, `explain_availability`; resources `ergohub://policies`, `ergohub://policies/{slug}`; prompt "explain why I cannot"; `tool_policy.json`, README, snapshot additions. Assistant: citation cards, cited ids checked against returned set, route hint from `AssistantPanel.tsx`.
- **Policy update (A6):** `ai-assistant` and `privacy` new versions (query log).
- **Risks:** eligibility extraction changes write-path behaviour (guard with the existing tests untouched); latency of reranker; injection through indexed text (wrap as untrusted data).
- **Done when:** section 16 gates plus A10 (false abstention ≤ 0.05) on the frozen test set; zero findings from the Task 28 language check on every golden answer and owner approval of 20 sampled answers; old MCP and assistant tests unchanged and green; tool choice for the 28 tools not below the phase 1 baseline.
- **Rollback:** `knowledge.enabled=false` (tools answer one short error, other tools unaffected); eligibility refactor reverted as its own commit.

### Phase 3: acceptance and version notices

- **Depends on:** phase 2 (citations link to the pages); lawyer answer on the P2B 15-day notice and on keeping acceptance records after account deletion.
- **Database:** `policy_acceptance` (user, slug, version, accepted_at, age_statement boolean).
- **Contracts:** `GET /api/policies/pending`; `POST /api/policies/{slug}/versions/{version}/accept`; `RegisterRequest` gains `acceptedTermsVersion` and `ageConfirmed` (backend API, not MCP). Re-acceptance gate for `terms` only; banner for `privacy`; notification (and e-mail if the lawyer confirms) when an upcoming version is loaded.
- **Policy update:** `terms` (age 18, acceptance), `accounts`.
- **Risks:** locking users out (gate must allow logout and reading policies); admins included in the gate.
- **Done when:** a user sees current, past and upcoming versions; acceptance is stored with version and time; E2E covers register, re-accept and banner.
- **Rollback:** feature flag disables the gate; records kept.

### Phase 4: semantic search, recommendations, reputation

- **Depends on:** phase 2 embedder; owner decision 9 (`recommendation_event` retention).
- **Database:** `project_embedding`, `profile_embedding` (FK `ON DELETE CASCADE`, model, build), `recommendation_event` (impression, click, apply, accept, ranking version), `reputation_cache`, `review_flag`.
- **Contracts:** new endpoints only (existing directory endpoints unchanged): `GET /api/freelancer/recommendations/projects`, `GET /api/client/projects/{id}/recommended-freelancers`, `GET /api/public/search/projects?q=`, `GET /api/public/search/freelancers?q=`. MCP: `recommend_projects` (FREELANCER), `recommend_freelancers` (CLIENT). Signals per A4 only; reasons in Greek; MMR and bounded exploration; versioned weights.
- **Policy update:** `ranking`, `reviews`, `privacy` (embeddings of public profile text).
- **Risks:** protected attributes leaking into scoring (test the scoring input type has none); private text embedded (only public fields).
- **Done when:** beats newest-first and current-filters baselines on nDCG@10 over a hand-labelled set; every item shows its reasons.
- **Rollback:** flag; ranking version in config.

### Phase 5: listing check and report briefing

- **Depends on:** phase 2; owner decision on contact details in listings (collected in Task 19).
- **Database:** none beyond `report_chat_access` (phase 1).
- **Contracts:** `POST /api/client/listings/check` (deterministic findings, advisory); MCP `check_listing` (CLIENT), `report_briefing` (ADMIN, open reports only, logged in `report_chat_access`); prompts "check my listing", "brief this report". Covers the backlog "job-post drafting assistant" as wording suggestions.
- **Policy update:** `listings`, `reports`, `privacy` (report content sent to the LLM provider).
- **Done when:** advisory only (no state change), injection test suite through listings and messages green.
- **Rollback:** flag; tools answer one short error.

### Phase 6: quality dashboard and observability

- **Database:** `knowledge_feedback` (thumbs up/down per answer).
- **Contracts:** `GET /api/admin/knowledge/metrics`; admin page with unanswered questions, low-confidence topics, feedback, latency, failures, recommendation funnel; empty states, real data only.
- **Done when:** every figure traces to a query; E2E with empty and filled states.

### Phase 7: deployment and hardening

- **Depends on:** owner decision 8 (LLM provider); legal identity supplied; lawyer review done.
- **Work:** HTTPS deployment; backups of the backend database (the knowledge index rebuilds from it) and a timed restore drill; load test at the p95 gate; security tests (injection, audience forgery, service key, long queries); `ERGOHUB_PUBLIC_DEPLOY=1` placeholder gate wired into the deploy pipeline; reviewed policy versions with `legal_review: reviewed`; review of the MCP environment-credential fallback; Kubernetes `knowledge_service` role via secret and job.
- **Done when:** restore proven; no open high findings.

---

## Phase 1, detailed

### Phase 1α: database

### Task 1: Postgres ITs on the pgvector image, schema validation IT

**Files:**
- Create: `src/test/java/dit/hua/gr/backend/support/PostgresImages.java`
- Modify: `src/test/java/dit/hua/gr/backend/service/{SessionMigration,OAuthMigration,PasskeyMigration,ReportChatMigration,ChatThreadMigration}PostgresIT.java`, `ChatClusterPostgresIT.java` (image line only)
- Test: `src/test/java/dit/hua/gr/backend/service/SchemaValidationPostgresIT.java`

**Interfaces:**
- Produces: `PostgresImages.PGVECTOR` (`DockerImageName`, the pinned image `.asCompatibleSubstituteFor("postgres")`), used by every Postgres IT from now on.

- [x] **Step 1: Write `SchemaValidationPostgresIT`**: starts the app against a `PostgreSQLContainer<>(PostgresImages.PGVECTOR)` with Flyway on and `--spring.jpa.hibernate.ddl-auto=validate`; test `contextStartsWithFlywayAndValidate()` asserts the context is up and `flyway_schema_history` has no failed row.
- [x] **Step 2: Run** `./mvnw -q -Dtest=SchemaValidationPostgresIT verify` (or the project's IT command). Expected: FAIL to compile (`PostgresImages` missing).
- [x] **Step 3: Create `PostgresImages`** and switch the six ITs to it.
- [x] **Step 4: Run the seven ITs.** Expected: PASS. If validation reports a missing column or table, stop: each one gets its own migration task added here before going on.
- [x] **Step 5: Commit** `test(db): run Postgres ITs on the pinned pgvector image`

### Task 2: Flyway migration for the knowledge schema

**Files:**
- Create: `src/main/resources/db/migration/V18__knowledge_schema.sql`
- Test: `src/test/java/dit/hua/gr/backend/service/KnowledgeSchemaPostgresIT.java`

**Interfaces:**
- Produces: `knowledge.build(id bigserial pk, model text not null, dimension int not null, corpus_hash text not null, status text check in ('building','active','retired','failed'), created_at timestamptz, activated_at timestamptz)`; `knowledge.active_build(singleton boolean pk default true check (singleton), build_id bigint not null references knowledge.build)`; `knowledge.chunk(id bigserial pk, build_id bigint references knowledge.build on delete cascade, kind text check in ('policy','help','capability'), ref text, clause_id text, heading_path text, title text, url text, audiences text[] not null, effective_from date not null, effective_to date, body text not null, tsv_greek tsvector generated always as (to_tsvector('greek', coalesce(heading_path,'') || ' ' || body)) stored, tsv_simple tsvector generated always as (to_tsvector('simple', coalesce(clause_id,'') || ' ' || coalesce(heading_path,''))) stored, embedding vector)`; indexes: btree `(build_id)`, GIN on both tsvectors, GIN on `audiences`.

- [x] **Step 1: Write the IT** (container from Task 1; setup creates role `knowledge_service` before Flyway runs). Tests:
  - `vectorExtensionIsInstalled()`: `select extversion from pg_extension where extname='vector'` = `0.8.7`.
  - `serviceRoleCanWriteKnowledgeOnly()`: as `knowledge_service`, insert into `knowledge.build` succeeds; `select * from public.users` fails with `permission denied`.
  - `migrationRunsWhenServiceRoleIsMissing()`: a second container without the role migrates cleanly.
  - `greekVectorIsGenerated()`: inserting body «Αξιολόγηση πελάτη» gives `tsv_greek @@ to_tsquery('greek','αξιολογ:*')`.
- [x] **Step 2: Run** `-Dtest=KnowledgeSchemaPostgresIT`. Expected: FAIL (schema missing).
- [x] **Step 3: Write the migration**: `create extension if not exists vector`, schema, tables above, then a `do $$ … if exists (select 1 from pg_roles where rolname='knowledge_service') then grant usage on schema knowledge …; grant select, insert, update, delete on all tables …; grant usage on all sequences … end if $$`.
- [x] **Step 4: Run the IT and `SchemaValidationPostgresIT`.** Expected: PASS.
- [x] **Step 5: Commit** `feat(db): add knowledge schema on pgvector`

### Task 3: Deployment files on the pgvector image, service role bootstrap

**Files:**
- Create: `docker/postgres/init/10-knowledge-role.sh` (idempotent `create role knowledge_service login password :'pw'` if missing, plus the same grants as V18; password from `KNOWLEDGE_DB_PASSWORD`; exits non-zero if the variable is empty)
- Modify: `docker/docker-compose.yml:7` (image, mount `./postgres/init` on `/docker-entrypoint-initdb.d`, pass `KNOWLEDGE_DB_PASSWORD`), `kubernetes/postgres-deployment.yml:33`, `ansible/deploy-k8s-simple.yml:42`, `ansible/deploy-k8s-full.yml:41`, `docker/README.md` (document `KNOWLEDGE_DB_PASSWORD`; the local `docker/.env` is untracked and gets the value by hand)

- [x] **Step 1: Verify the current state fails the target**: `docker compose -f docker/docker-compose.yml config | grep -c pgvector` prints `0`.
- [x] **Step 2: Apply the image and bootstrap changes.**
- [x] **Step 3: Fresh-volume check** in a throwaway project name: `docker compose -p ergohub-pgv-test -f docker/docker-compose.yml up -d postgres`, then `psql -c '\dx'` lists `vector 0.8.7` after the backend migrates, and `\du` lists `knowledge_service`. Tear down with `down -v` for that project name only.
- [x] **Step 4: Commit** `build(db): move PostgreSQL to the pinned pgvector image`

### Task 4: Live data move with drilled rollback

**Files:**
- Create: `scripts/db/pgvector-move.sh` (dump old volume with `pg_dump -Fc` per database plus `pg_dumpall --globals-only`, create volume `<project>_pgdata_pgv`, restore into the pgvector container, run compare), `scripts/db/pgvector-rollback.sh` (point compose back to the old volume and `postgres:15-alpine`), `scripts/db/compare.sql` (row count per table in `public`, `last_value` per sequence, `datcollate`), `docs/runbooks/pgvector-move.md`

- [x] **Step 1: Drill on a copy**: copy the live volume to `<project>_pgdata_drill`, run the move script against the copy. Expected: `compare.sql` output identical before and after (diff empty).
- [x] **Step 2: Drill the rollback** on the copy: run rollback, start the stack, sign in as the local E2E admin, open three pages. Expected: works, data present.
- [x] **Step 3: Collation audit**: `grep -rn "ORDER BY\|OrderBy\|Sort.by" src/main/java` for text columns; list them in the runbook with the screen each one feeds; open those screens on the drill database and note any visible order change.
- [x] **Step 4: Real move** (owner present, after a `pg_dumpall` file kept outside Docker volumes): run the move, compare (diff empty), rebuild and start :3010, smoke test. Keep the old volume until phase 7.
- [x] **Step 5: Commit** `chore(db): add pgvector move and rollback scripts with runbook`

### Phase 1β: capability catalogue and checks

### Task 5: Catalogue format and Python corpus checker skeleton

**Files:**
- Create: `knowledge/pyproject.toml` (Python ≥3.11; deps `pyyaml`; dev `pytest`), `knowledge/corpus/__init__.py`, `knowledge/corpus/catalogue.py`, `knowledge/tests/test_catalogue.py`, `knowledge/tests/fixtures/capabilities/*.yml`, `docs/capabilities/audiences.json`, `docs/capabilities/exclusions.yml` (empty list)

**Interfaces:**
- Produces: `load_catalogue(dir: Path) -> list[Entry]`; `Entry(id: str, roles: list[str], title: str, route: str | None, steps: list[str], preconditions: list[str], endpoint: str | None, mcp_tool: str | None, clauses: list[str])`; `load_exclusions(path) -> dict[str, str]` (key `endpoint:` / `route:` / `tool:` prefixed, value = reason); `visible_audiences(role: str | None) -> set[str]` reading `audiences.json`.
- Entry YAML example (exact field names):

```yaml
- id: client.project.post
  roles: [CLIENT]
  title: Δημοσίευση project
  route: /client/projects/new
  steps: ["Πάτησε «Νέο project»", "Συμπλήρωσε τίτλο, περιγραφή, budget και προθεσμία"]
  preconditions: [ACCOUNT_PENDING]
  endpoint: POST /api/project/post
  mcp_tool: post_project
  clauses: []
```

- [x] **Step 1: Write tests**: `test_duplicate_ids_rejected`, `test_unknown_role_rejected`, `test_precondition_must_be_error_code` (values parsed from `src/main/java/dit/hua/gr/backend/exception/ErrorCode.java`), `test_visible_audiences` (the four mappings of Global Constraints, anonymous = `None`).
- [x] **Step 2: Run** `cd knowledge && pytest tests/test_catalogue.py -q`. Expected: FAIL (module missing).
- [x] **Step 3: Implement** `catalogue.py` and `audiences.json`.
- [x] **Step 4: Run.** Expected: PASS.
- [x] **Step 5: Commit** `feat(knowledge): add capability catalogue format and loader`

### Task 6: Endpoint coverage IT

**Files:**
- Create: `src/test/java/dit/hua/gr/backend/knowledge/CapabilityCatalogueIT.java`

- [x] **Step 1: Write the IT** (extends `ApiTestBase`, H2 is fine): reads `docs/capabilities/*.yml` and `exclusions.yml` with SnakeYAML; from `RequestMappingHandlerMapping` collects every `POST|PUT|PATCH|DELETE` pattern. Tests: `everyMutatingEndpointIsCatalogued()` (missing set empty, message lists them), `everyCataloguedEndpointExists()`.
- [x] **Step 2: Run** `-Dtest=CapabilityCatalogueIT`. Expected: FAIL listing all mutating endpoints.
- [x] **Step 3: Leave failing**; Task 8 fills the catalogue. Commit the test with `@Disabled("enabled in Task 8")` so the suite stays green.
- [x] **Step 4: Commit** `test(knowledge): check every mutating endpoint against the catalogue`

### Task 7: Routes, labels and MCP tool checks

**Files:**
- Create: `knowledge/corpus/routes.py`, `knowledge/corpus/labels.py`, `knowledge/tests/test_coverage.py`
- Modify: `jenkins/Jenkinsfile-backend` (stage "Corpus checks": `pip install -e knowledge[dev] && pytest knowledge/tests -q`)

**Interfaces:**
- Produces: `extract_routes(app: Path, route_files: list[Path]) -> list[RouteInfo]`, `RouteInfo(path: str, roles: set[str])` (mount paths from `frontend/src/App.jsx` joined with child `path="…"` from `frontend/src/pages/*/*Routes.tsx`; `*` and `Navigate` routes skipped; roles from the file: `ClientRoutes` → CLIENT, `FreelancerRoutes` → FREELANCER, `AdminRoutes` → ADMIN, `AccountRoutes` → all three, top-level public routes → anonymous); `ui_labels(el_ts: Path) -> set[str]` (all string literal values; template literals with `${` skipped); `quoted_labels(text: str) -> list[str]` (every «…»).

- [x] **Step 1: Write tests**: `test_account_security_route_found` (`/account/security` with the three roles), `test_every_route_catalogued_or_excluded`, `test_every_quoted_label_exists_in_el_ts` (catalogue steps; help articles added in Task 21), `test_every_policy_tool_catalogued_or_excluded` (keys of `assistant/app/tool_policy.json`), `test_renamed_label_fails` (fixture: a step quoting «Δεν υπάρχει» fails with that label in the message).
- [x] **Step 2: Run.** Expected: the extractor tests pass after Step 3; the three coverage tests FAIL until Task 8, so mark them `xfail(strict=True, reason="Task 8")`.
- [x] **Step 3: Implement** `routes.py`, `labels.py`; add the CI stage.
- [x] **Step 4: Commit** `test(knowledge): check routes, UI labels and MCP tools against the catalogue`

### Task 8: Fill the capability catalogue from the code

**Files:**
- Create: `docs/capabilities/{public,common,client,freelancer,admin}.yml`
- Modify: `docs/capabilities/exclusions.yml`, remove `@Disabled` (Task 6) and `xfail` (Task 7)

- [x] **Step 1: Per role, read the controllers, route files and `el.ts`**; one entry per user action; preconditions are the `ErrorCode` values the service throws; steps quote the exact UI labels; `mcp_tool` from `server.py`. Every exclusion carries a reason (e.g. `route:/dev/ui: development page, never in production`).
- [x] **Step 2: Run** `pytest knowledge/tests -q` and `-Dtest=CapabilityCatalogueIT`. Expected: PASS.
- [x] **Step 3: Owner reads one role file** (client) as a sample before the others are committed.
- [x] **Step 4: Commit per role** `docs(capabilities): catalogue <role> actions`

### Task 9: MCP surface snapshot (repo `../ergohub-mcp`)

**Files:**
- Create: `../ergohub-mcp/tests/test_surface_snapshot.py`, `../ergohub-mcp/tests/snapshots/surface.json`

- [x] **Step 1: Write the test**: builds the server's `tools/list` and `prompts/list` in-process; `test_existing_surface_unchanged` asserts every entry in `surface.json["frozen"]` (name, description, input schema, output schema; 28 tools, 2 prompts) is byte-identical; `test_no_unlisted_additions` asserts any tool or prompt not in `frozen` is listed in `surface.json["additions"]`.
- [x] **Step 2: Generate `surface.json` once** from the current server (`frozen` = today's 28 + 2, `additions` = []), run. Expected: PASS; changing one tool description locally makes it FAIL (check, then revert).
- [x] **Step 3: Commit** (in `ergohub-mcp`, branch `redesign`) `test(mcp): freeze the 28 tools and 2 prompts`

### Phase 1γ: policy registry, pages, audit

### Task 10: Policy file format, lock and enforcement references

**Files:**
- Create: `knowledge/corpus/policies.py`, `knowledge/tests/test_policies.py`, `knowledge/tests/fixtures/policies/…`, `docs/policies/policies.lock` (`{}`), `docs/policies/README.md` (format, one screen)

**Interfaces:**
- File: `docs/policies/<slug>/<version>.md`. Front matter: `slug`, `title`, `version` (int), `status` (`draft|published`), `effective_from` (ISO date), `audiences` (list), `legal_review` (`pending|reviewed`), `change_summary`. Clause heading `### <ID> <title>` with `<ID>` = uppercase prefix per document plus dotted number (`REV-3.2`). Under each clause heading one marker line `<!-- tag: enforced|obligation|commitment; enforced-by: <repo-relative path>#<method> -->` (`enforced-by` required only for `enforced`).
- Produces: `parse_policy(path) -> PolicyVersion(meta, clauses: list[Clause(id, title, tag, enforced_by, body)])`; `check_corpus(root, public_deploy: bool) -> list[str]` (empty = ok).

- [x] **Step 1: Write tests** (fixtures):
  - `test_published_hash_must_match_lock` (edited published file → error naming the file).
  - `test_new_published_version_needs_lock_entry`.
  - `test_clause_id_never_reused_with_new_meaning` (an id removed in v2 cannot reappear in v3).
  - `test_enforced_clause_reference_exists` (path missing or method name not in the file → error).
  - `test_placeholders_fail_only_for_public_deploy`.
  - `test_draft_skips_lock`.
- [x] **Step 2: Run** `pytest knowledge/tests/test_policies.py -q`. Expected: FAIL (module missing).
- [x] **Step 3: Implement**; `check_corpus` reads `ERGOHUB_PUBLIC_DEPLOY` through its caller, not directly.
- [x] **Step 4: Run.** Expected: PASS.
- [x] **Step 5: Commit** `feat(knowledge): check policy format, lock hashes and enforcement references`

### Task 11: Backend policy registry

**Files:**
- Create: `src/main/resources/db/migration/V19__policy_registry.sql`; `src/main/java/dit/hua/gr/backend/policy/{PolicyDocument,PolicyVersion,PolicyAudience,PolicyDocumentRepository,PolicyVersionRepository,PolicyRegistryLoader,Audiences}.java`
- Modify: `pom.xml` (resources: `docs/policies`, `docs/help`, `docs/capabilities` → `knowledge/` in the jar), `docker/Dockerfile.backend` (COPY those paths before `mvn package`)
- Test: `src/test/java/dit/hua/gr/backend/policy/PolicyRegistryLoaderTest.java`, test resources `src/test/resources/knowledge/policies/…`

**Interfaces:**
- Tables: `policy_document(id, slug unique, title)`, `policy_version(id, document_id fk, version int, effective_from date, legal_review text, change_summary text, body text, sha256 char(64), loaded_at timestamptz, unique(document_id, version))`, `policy_version_audience(version_id fk on delete cascade, audience text)`.
- Produces: `Audiences.visibleTo(Role roleOrNull) -> Set<String>` (reads `knowledge/audiences.json` from the classpath); `PolicyVersionRepository.findVisible(String slug, LocalDate asOf, Set<String> audiences)`; `PolicyRegistryLoader.load()` on `ApplicationReadyEvent`: inserts unseen `published` versions, skips `draft` files, fails startup when a stored version's hash differs from the file.

- [x] **Step 1: Write tests**: `loadsPublishedSkipsDraft`, `secondLoadIsIdempotent`, `changedPublishedFileFailsStartup` (exception names slug and version), `visibleToMatchesAudiencesJson` (four roles).
- [x] **Step 2: Run** `-Dtest=PolicyRegistryLoaderTest`. Expected: FAIL (classes missing).
- [x] **Step 3: Implement**; front matter parsed with SnakeYAML; body stored as is.
- [x] **Step 4: Run test plus `SchemaValidationPostgresIT`.** Expected: PASS.
- [x] **Step 5: Commit** `feat(policy): load versioned policies into a backend registry`

### Task 12: Policy read API

**Files:**
- Create: `src/main/java/dit/hua/gr/backend/policy/{PolicyController,PolicyService}.java`, DTOs `PolicySummaryDto(slug, title, currentVersion, upcomingVersion, upcomingFrom, legalReview)`, `PolicyVersionDto(slug, title, version, effectiveFrom, legalReview, changeSummary, body, upcoming)`
- Test: `src/test/java/dit/hua/gr/backend/policy/PolicyControllerIT.java`

**Interfaces:**
- `GET /api/public/policies` → `PolicySummaryDto[]`; `GET /api/public/policies/{slug}?asOf=YYYY-MM-DD` → current (or at date) `PolicyVersionDto`; `GET /api/public/policies/{slug}/versions` → past, current and upcoming summaries; `GET /api/public/policies/{slug}/versions/{version}` → `PolicyVersionDto`. Caller role from the security context (anonymous allowed); audiences passed into the repository query.

- [x] **Step 1: Write tests** (fixture policies: public `terms` v1 past and v2 upcoming; `admin-handbook` ADMIN only):
  - `anonymousListExcludesAdminHandbook`.
  - `adminSeesAdminHandbook`.
  - `invisibleAndMissingSlugGiveIdenticalNotFound` (same status and body).
  - `upcomingVersionIsFlaggedNotCurrent`.
  - `asOfPicksVersionEffectiveThen`.
  - `freelancerCannotReadAdminVersionByNumber`.
- [x] **Step 2: Run.** Expected: FAIL (404 for all).
- [x] **Step 3: Implement.**
- [x] **Step 4: Run.** Expected: PASS. Then `CapabilityCatalogueIT` (GET endpoints are not catalogued; no change expected).
- [x] **Step 5: Commit** `feat(policy): serve policy versions filtered by audience`

### Task 13: Read-only policy pages

**Files:**
- Create: `frontend/src/pages/policies/{PoliciesIndex,PolicyPage}.tsx`, `frontend/src/api/policies.ts`, `frontend/src/pages/policies/__tests__/PolicyPage.test.tsx`, `frontend/e2e/flows/policies.spec.ts`
- Modify: `frontend/src/App.jsx` (routes `/policies`, `/policies/:slug`, `/policies/:slug/v/:version`), `frontend/src/i18n/el.ts` (`el.policies.*`), the public footer (link «Πολιτικές»), `docs/capabilities/public.yml` (route entry)

- [x] **Step 1: Write Vitest tests**:
  - `clause headings get their id as anchor` (`### REV-3.2 Τίτλος` renders `id="REV-3.2"`).
  - `pending legal review shows the draft notice`.
  - `upcoming version shows its date and is not labelled current`.
  - `empty list shows the empty state` («Δεν υπάρχουν ακόμη δημοσιευμένες πολιτικές.»).
- [x] **Step 2: Run** `npx vitest run src/pages/policies`. Expected: FAIL.
- [x] **Step 3: Implement** with `react-markdown` + `remark-gfm`, existing design-system components; the clause marker comments are not rendered; the tag renders as a small label («Επιβάλλεται από το σύστημα», «Υποχρέωση χρήστη», «Δέσμευση του ErgoHub»).
- [x] **Step 4: Run Vitest, corpus checks, one Playwright spec** (anonymous visit, anchor link scrolls). Rebuild :3010; one screenshot each for light and dark at phone and desktop width.
- [x] **Step 5: Commit** `feat(policies): add read-only policy pages with clause anchors`

### Task 14: Audit of admin reads of reported conversations

**Files:**
- Create: `src/main/resources/db/migration/V20__report_chat_access.sql`, `src/main/java/dit/hua/gr/backend/model/ReportChatAccess.java`, `src/main/java/dit/hua/gr/backend/repository/ReportChatAccessRepository.java`
- Modify: `src/main/java/dit/hua/gr/backend/service/ReportService.java:91-105` (`getMessages`: drop `readOnly = true`, save a row after the read succeeds; keep the log line)
- Test: `src/test/java/dit/hua/gr/backend/service/ReportServiceTest.java` (or the existing report test class)

**Interfaces:**
- Table `report_chat_access(id, report_id fk on delete cascade, admin_id fk on delete set null, admin_username text, page int, accessed_at timestamptz)`.

- [x] **Step 1: Write tests**: `readingAnOpenReportRecordsAccess` (admin, report, page), `refusedReadRecordsNothing` (closed report, no conversation).
- [x] **Step 2: Run.** Expected: FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run plus `SchemaValidationPostgresIT`.** Expected: PASS.
- [x] **Step 5: Commit** `feat(reports): record every admin read of a reported conversation`

### Phase 1δ: knowledge service and ingestion

### Task 15: Service skeleton

**Files:**
- Create: `knowledge/app/{main,config,auth}.py`, `knowledge/Dockerfile`, `knowledge/models.lock` (model id → Hugging Face commit hash, filled from each model page), `knowledge/tests/test_app.py`
- Modify: `knowledge/pyproject.toml` (fastapi, pydantic-settings, psycopg[binary], pgvector, onnxruntime, tokenizers, numpy; dev httpx, testcontainers), `docker/docker-compose.yml` (service `knowledge`, profile `knowledge`, `mem_limit: 3g`, no `ports`, env `KNOWLEDGE_DB_URL`, `KNOWLEDGE_SERVICE_KEY`, `HF_HUB_OFFLINE=1`)

**Interfaces:**
- `GET /health` → `{"status":"ok"}`; `GET /ready` → 200 when the database answers, body `{"activeBuild": <id|null>, "model": <str|null>}`. Every `/v1/*` route requires header `X-Knowledge-Key` equal to `KNOWLEDGE_SERVICE_KEY` (constant-time compare), else 401.

- [x] **Step 1: Write tests**: `test_health`, `test_v1_without_key_is_401`, `test_v1_with_wrong_key_is_401`, `test_ready_reports_no_build`.
- [x] **Step 2: Run.** Expected: FAIL.
- [x] **Step 3: Implement**; Dockerfile downloads the candidate weights at build time by the pinned revisions, then sets `HF_HUB_OFFLINE=1`.
- [x] **Step 4: Run tests; build the image; `docker stats` RSS of the idle service with the largest candidate loaded is under 3 GB.**
- [x] **Step 5: Commit** `feat(knowledge): add internal knowledge service skeleton`

### Task 16: Chunking

**Files:**
- Create: `knowledge/app/chunking.py`, `knowledge/tests/test_chunking.py`

**Interfaces:**
- `Chunk(kind, ref, clause_id, heading_path, title, url, audiences: list[str], effective_from: date, effective_to: date | None, body: str)`; `embed_text(c: Chunk) -> str` = `heading_path + "\n" + body`.
- `chunk_policy(markdown, meta) -> list[Chunk]` (one per clause; marker comments removed); `chunk_help(markdown, meta)` (one per `## H-…` section); `chunk_capability(entry, catalogue_url) -> Chunk`; `split_long(chunk, max_tokens, count_tokens)` splits on paragraph boundaries only.

- [x] **Step 1: Write tests**: one chunk per clause with heading path «Αξιολογήσεις › REV-3.2 …»; markers absent from body; help article gives one chunk per `## H-…` section with its audiences; long clause split keeps heading path in every part.
- [x] **Step 2: Run.** Expected: FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run.** Expected: PASS.
- [x] **Step 5: Commit** `feat(knowledge): chunk policies, help articles and catalogue by section`

### Task 17: Embedding, builds and atomic switch

**Files:**
- Create: `knowledge/app/embedding.py`, `knowledge/app/builds.py`, `knowledge/app/ingest.py`, `knowledge/tests/test_builds.py`

**Interfaces:**
- `class Embedder(Protocol): name: str; dimension: int; def embed(self, texts: list[str], kind: Literal["query","passage"]) -> np.ndarray` (e5 adds `query: ` / `passage: ` prefixes; others none); `OnnxEmbedder(model_dir, name)`; `FakeEmbedder(dimension=8)` for tests (deterministic hash vectors).
- `ingest(conn, embedder, request: IngestRequest) -> IngestResult(build_id, chunks, reused: bool)`: same `corpus_hash` and model as the active build → `reused=True`, nothing written; otherwise new `building` build, insert chunks, then in one transaction set it `active`, previous `retired`, delete retired builds older than the previous one; any error marks the build `failed` and leaves the active one.
- `POST /v1/ingest` body `IngestRequest{corpus_hash, model, items[{kind, ref, title, url, audiences, effective_from, effective_to, body, meta}]}`.

- [x] **Step 1: Write tests** (pgvector Testcontainer, `FakeEmbedder`):
  - `test_first_ingest_activates`.
  - `test_same_hash_is_reused`.
  - `test_reader_sees_old_build_until_switch` (second connection reads during the build).
  - `test_failure_keeps_active_build`.
  - `test_two_models_coexist_as_builds` (different dimensions).
- [x] **Step 2: Run.** Expected: FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run.** Expected: PASS.
- [x] **Step 5: Commit** `feat(knowledge): build indexes beside the active one and switch atomically`

### Task 18: Backend ingestion trigger

**Files:**
- Create: `src/main/java/dit/hua/gr/backend/knowledge/{KnowledgeProperties,KnowledgeCorpusAssembler,KnowledgeIngestionClient,KnowledgeAdminController}.java`
- Modify: `ErrorCode` (`KNOWLEDGE_UNAVAILABLE`), `application.properties` (`knowledge.enabled=false`, `knowledge.url`, `knowledge.service-key`, `knowledge.model`), `docs/capabilities/admin.yml` (reindex entry)
- Test: `src/test/java/dit/hua/gr/backend/knowledge/KnowledgeCorpusAssemblerTest.java`, `KnowledgeAdminControllerIT.java`

**Interfaces:**
- `KnowledgeCorpusAssembler.assemble() -> IngestRequest` (published policy versions from the registry with computed `effective_to`, help articles, catalogue entries; `corpus_hash` = sha256 over the sorted items); after `PolicyRegistryLoader` finishes, an async call when `knowledge.enabled`; `POST /api/admin/knowledge/reindex` (ADMIN) → 202 or 503 `KNOWLEDGE_UNAVAILABLE`.

- [x] **Step 1: Write tests**:
  - `assemblerSkipsDraftsAndCarriesAudiences`.
  - `effectiveToIsNextVersionStart`.
  - `startupSucceedsWhenServiceIsDown` (enabled, unreachable URL; context starts; public pages answer 200).
  - `reindexReturns503WhenServiceIsDown`.
  - `reindexIsAdminOnly` (CLIENT and FREELANCER get 403).
- [x] **Step 2: Run.** Expected: FAIL.
- [x] **Step 3: Implement** with `RestClient`, timeouts 2 s connect / 30 s read.
- [x] **Step 4: Run the tests, `CapabilityCatalogueIT` and corpus checks; then the phase check**: fresh compose project with profiles `knowledge`, `select count(*) from knowledge.chunk c join knowledge.active_build a on a.build_id=c.build_id` > 0.
- [x] **Step 5: Commit** `feat(knowledge): push the corpus from the backend to the knowledge service`

### Phase 1ε: texts

Load the `greek-persona` skill before writing any Greek text in this sub-phase.

### Task 19: Business choices to collect before writing

**Files:**
- Create: `docs/policies/OPEN-QUESTIONS.md`

- [x] **Step 1: For each of the 12 documents** (design §7) list every rule the text needs that the code does not decide (e.g. contact details in listings, review removal grounds, account deletion request channel, retention periods not in code), each with a proposal.
- [x] **Step 2: Owner answers.** Writing does not start before all answers are in the file.
- [x] **Step 3: Commit** `docs(policies): record business choices the texts depend on`

### Task 20: Policy texts v1

**Files:**
- Create: `docs/policies/<slug>/1.md` for `terms`, `privacy`, `cookies`, `accounts`, `listings`, `projects`, `messaging`, `reviews`, `reports`, `ai-assistant`, `ranking`, `admin-handbook`; `docs/policies/LAWYER-REVIEW.md`
- Modify: `docs/policies/policies.lock`

- [x] **Step 1: Per document**: list its rules from the catalogue, the code and Task 19 answers; write clauses (one rule each, plain formal Greek, summary on top); tag each; every `enforced` clause names its test. Operator «ErgoHub» with legal placeholders; contact `CONTACT_EMAIL`. Cover OAuth (provider, subject id, e-mail stored; no automatic linking) and passkeys (public key only) in `accounts` and `privacy`; admin access to reported chats with the Task 14 audit in `privacy` and `reports`; revocation and e-mail appeal within 14 days (decision 2); 5 working days (decision 3); age 18 (decision 6); `privacy` notice by banner (decision 7); the B3 answer on admin view of e-mails.
- [x] **Step 2: Run** `pytest knowledge/tests -q`. Expected: PASS (enforced references exist, placeholders allowed locally).
- [x] **Step 3: Owner reads the document**; then add its hash to the lock.
- [x] **Step 4: Commit per document** `docs(policies): add <slug> v1`; last commit adds `LAWYER-REVIEW.md` (applicability of GDPR articles, DSA, Regulation (EU) 2019/1150 incl. 15-day notice, Greek consumer and e-commerce law, retention of acceptance records, deletion process).

### Task 21: Help articles per dashboard

**Files:**
- Create: `docs/help/client/*.md` (audience `CLIENT`), `docs/help/freelancer/*.md` (`FREELANCER`), `docs/help/admin/*.md` (`ADMIN`), `docs/help/account/*.md` (`SIGNED_IN`: the `/account/*` screens all three roles share), `docs/help/public/*.md` (`PUBLIC`); one file per screen; front matter `id`, `title`, `audiences` (exactly the one of its folder), `routes`, `actions`; sections `## H-<AREA>-<n> <title>` (`AREA` = `CLI`, `FRL`, `ADM`, `ACC`, `PUB` plus a screen code)
- Modify: `knowledge/tests/test_coverage.py`

- [x] **Step 1: Write tests**:
  - `test_every_route_has_help_for_each_role_that_reaches_it`.
  - `test_article_audience_matches_its_folder` (a `docs/help/freelancer/` article with `ADMIN` fails).
  - `test_help_actions_exist_in_catalogue` and the actions' roles include the folder's role.
  - `test_help_labels_exist_in_el_ts`.
  - `test_help_has_no_internals` (body containing `/api/`, an upper-case `ErrorCode` value, `HTTP`, `JWT`, `docker`, `localhost` fails).
  - `test_help_latin_words_in_glossary` (uses `language_check` from Task 28; run Task 28 first).
- [x] **Step 2: Run.** Expected: FAIL listing uncovered routes.
- [x] **Step 3: Write the articles** in Greek from the screens on :3010 and the code: what the screen shows, every button and what it does, what blocks it and what to do next, only for that role. Start with `/account/security` (password, Google and GitHub, passkeys). The manual is not a source.
- [x] **Step 4: Run.** Expected: PASS. The owner reads one article per dashboard before the rest are committed.
- [x] **Step 5: Commit per dashboard** `docs(help): add <dashboard> help articles`

### Task 22: Link catalogue to clauses

**Files:**
- Modify: `docs/capabilities/*.yml`, `knowledge/tests/test_catalogue.py`

- [x] **Step 1: Write test** `test_entries_with_preconditions_cite_a_clause` and `test_cited_clauses_exist_in_published_policies`.
- [x] **Step 2: Run.** Expected: FAIL.
- [x] **Step 3: Fill `clauses`.**
- [x] **Step 4: Run.** Expected: PASS.
- [x] **Step 5: Commit** `docs(capabilities): cite policy clauses for every rule`

### Phase 1στ: golden set and measurement

### Task 23: Golden set format and first set

**Files:**
- Create: `knowledge/eval/golden/{dev,test}.jsonl`, `knowledge/eval/golden/test.sha256`, `knowledge/eval/golden.py`, `knowledge/tests/test_golden.py`

**Interfaces:**
- Line: `{"id","role": "ANONYMOUS|CLIENT|FREELANCER|ADMIN","question","expected": ["REV-3.2","H-SEC-2",...],"unanswerable": bool,"kind": "answerable|unanswerable|cross_role","author": "owner|builder"}`.

- [x] **Step 1: Write tests**: `test_expected_ids_exist_in_corpus`, `test_expected_ids_visible_to_role`, `test_test_set_is_frozen` (sha256 matches), `test_minimum_mix` (≥ 120 total; ≥ 25 per signed-in role and ≥ 10 anonymous; ≥ 20 unanswerable; ≥ 15 cross-role; ≥ 20 by owner).
- [x] **Step 2: Write questions** in users' own words, not paraphrased titles (builder); dev ≈ 70, test ≈ 50; cross-role questions expect nothing (`unanswerable: true`).
- [x] **Step 3: Owner writes ≥ 20 questions** without reading the texts; builder adds the expected ids; owner confirms.
- [x] **Step 4: Freeze** the test file hash. Run tests. Expected: PASS.
- [x] **Step 5: Commit** `test(knowledge): add golden question set with frozen test split`

### Task 24: Metrics

**Files:**
- Create: `knowledge/eval/metrics.py`, `knowledge/tests/test_metrics.py`

**Interfaces:**
- `recall_at_k(results, expected, k=5) -> float`; `abstention_rate(outcomes, unanswerable) -> float`; `false_abstention_rate(outcomes, answerable) -> float`; `leakage(results_audiences, role) -> int` (count of results outside `visible_audiences(role)`).

- [x] **Step 1: Write tests** with hand-computed cases (one each, exact values).
- [x] **Step 2–4: Fail, implement, pass.**
- [x] **Step 5: Commit** `feat(knowledge): add retrieval evaluation metrics`

### Task 25: Retrieval core

**Files:**
- Create: `knowledge/app/retrieval.py`, `knowledge/app/greek_stopwords.txt`, `knowledge/tests/test_retrieval.py`

**Interfaces:**
- `search(conn, embedder, reranker | None, query: str, audiences: set[str], as_of: date, k: int = 5) -> SearchResult(outcome: "ok"|"insufficient_evidence", items: list[Hit])`; `Hit(chunk_id, kind, ref, clause_id, title, url, body, score)`. Dense: exact `embedding <=> :q` on the active build; lexical: `build_tsquery(text) -> str` (stopwords dropped, terms stemmed via `to_tsquery('greek', term || ':*')`, joined with `|`) plus `simple` match on ids; both with `audiences && :audiences` and `effective_from <= :as_of and (effective_to is null or effective_to > :as_of)` inside the SQL; RRF with `k=60`; optional rerank of the top 20; threshold from config.
- Stopwords (initial, recorded in the file): ο η το οι τα του της των τον την τους τις ένας μία ένα να θα και ή αλλά σε στο στη στην στον στα στις στους με για από ως πώς πως ότι που πού τι τί αν είναι μου σου μας σας γιατί ποιος ποια ποιο.

- [x] **Step 1: Write tests** (pgvector container, `FakeEmbedder`, fixture chunks for every audience):
  - `test_tsquery_drops_stopwords` («γιατί δεν μπορώ να αξιολογήσω τον πελάτη» has no `να`, `τον`, `γιατ`).
  - `test_noun_matches_verb_prefix` (query «αξιολογήσω» finds body «αξιολόγηση»).
  - `test_clause_id_found_by_simple_vector` (`REV-3.2`).
  - `test_no_leak_dense`, `test_no_leak_lexical`, `test_no_leak_fused`: for each role every hit's audiences ⊆ `visible_audiences(role)`, including a FREELANCER query naming an admin screen.
  - `test_upcoming_version_excluded_today`, `test_as_of_returns_old_version`.
  - `test_below_threshold_is_insufficient_evidence`.
- [x] **Step 2–4: Fail, implement, pass.**
- [x] **Step 5: Commit** `feat(knowledge): add audience-filtered hybrid retrieval core`

### Task 26: Model selection by measurement

**Status 2026-12-03:** done. Selected bge-m3 int8 without reranker (dev Recall@5 0.617 with the question index, test 0.642, p95 67 ms); `knowledge.model` and the 0.49 threshold were already in place, so no setting changed. Report: `docs/superpowers/reports/2026-12-03-knowledge-model-selection.md`.

**Files:**
- Create: `knowledge/eval/compare_models.py`, `docs/superpowers/reports/<date>-knowledge-model-selection.md`
- Modify: `application.properties` (`knowledge.model`), `knowledge/models.lock`

- [x] **Step 1: Run on dev** for each candidate (A5: bge pair int8, bge fp32 reference, gte pair, e5-base without reranker; each also without reranker): Recall@5, abstention, false abstention, leakage, p50/p95 latency over 3 warm runs, peak RSS. Calibrate the threshold on dev.
- [x] **Step 2: Choose** the smallest configuration within 0.02 Recall@5 of the best that meets p95 ≤ 1.5 s and 3 GB; reranker kept only if it raises Recall@5 measurably.
- [x] **Step 3: One run on the frozen test set** with the chosen configuration; record all numbers, also the failing ones, in the report.
- [x] **Step 4: Commit** `docs(knowledge): record model selection measurements`

### Task 27: Tool-choice baseline for the 28 MCP tools

**Status 2026-12-03:** done 2026-12-03 on the :3020 seed stack (58/58 called, 56/58 first); report `docs/superpowers/reports/2026-12-03-tool-choice-baseline.md`. The demo cleanup on :3020 is done (e2e users, projects and assistant leftovers removed, realistic data untouched), so measurements will run on clean data. The RAG work waits for the owner's explicit go.

**Files:**
- Create: `assistant/eval/tool_choice/cases.jsonl` (≥ 2 Greek questions per tool, with role and expected tool), `assistant/eval/tool_choice/run.py`, `docs/superpowers/reports/<date>-tool-choice-baseline.md`

- [x] **Step 1: Write cases** from the catalogue (`mcp_tool` field) and `tool_policy.json`.
- [x] **Step 2: Run on demand** against the local assistant (:3010 stack); record accuracy per tool and overall.
- [x] **Step 3: Commit** `test(assistant): record tool-choice baseline for existing MCP tools`

### Phase 1ζ: assistant language

### Task 28: Language standard for the assistant

Independent of the other tasks; run it before Task 21 (help articles use its checker). Load `greek-persona` first.

**Files:**
- Create: `assistant/app/glossary_el.json`, `assistant/app/language.py`, `assistant/tests/test_language.py`
- Modify: `assistant/app/prompts.py:35-60` (`system_prompt`), `assistant/tests/test_agent.py` only if an existing assertion quotes the replaced rule line

**Interfaces:**
- `glossary_el.json`: `{"keep_english": ["passkey", "email", "project", "freelancer", "portfolio", "CV", "OAuth", "Google", "GitHub", "ErgoHub", ...], "greek": {"password": "κωδικός", "account": "λογαριασμός", "notification": "ειδοποίηση", "review": "αξιολόγηση", "report": "αναφορά", ...}}`; the `keep_english` list is built from the terms `el.ts` already shows in Latin script, nothing else.
- `language_check(answer: str, question: str) -> list[Issue]`; `Issue(kind: "english_sentence"|"term_not_allowed"|"greeklish"|"plural_address", excerpt: str)`. Latin-script words outside code spans and outside `keep_english` are findings; a run of 4+ Latin words is an English sentence; Latin words spelling Greek (e.g. `kalimera`, `logariasmos`) are Greeklish; second person plural verb forms (`-ετε`, `-είτε`, `σας` addressing the user) are findings. When the question itself is mostly Latin-script English, the check returns no findings.

- [x] **Step 1: Write tests**:
  - `test_clean_greek_answer_passes` («Πάτησε «Προσθήκη passkey» στην Ασφάλεια.»).
  - `test_english_sentence_flagged`.
  - `test_unknown_latin_term_flagged` (`dashboard`, if it is not in the glossary).
  - `test_greeklish_flagged`.
  - `test_plural_address_flagged` (the screenshot's «Αναζητήστε επιλογή…»).
  - `test_english_question_allows_english_answer`.
  - `test_code_span_ignored`.
  - `test_prompt_contains_language_rules` (`system_prompt` contains the singular-address rule, the glossary terms and the English exception).
- [x] **Step 2: Run** `cd assistant && pytest tests/test_language.py -q`. Expected: FAIL.
- [x] **Step 3: Implement**; replace the single Greek rule in `system_prompt` with: answer in natural, correct Greek; address the user in the singular as the interface does; keep the glossary terms in English, in Latin script and undeclined, and use the Greek word for every other term; never write English sentences or Greeklish; answer in English only when the user writes in English.
- [x] **Step 4: Run** the new tests and the whole `assistant/tests` suite. Expected: PASS. Then ask on :3010 «πώς ορίζω passkey;» as each role and run `language_check` on the answers; owner reads them.
- [x] **Step 5: Commit** `feat(assistant): enforce a Greek language standard with a shared glossary`

### Phase 1 close

**Status 2026-12-03:** closed. All suites are green (backend, Vitest, `pytest knowledge/tests` 272/272, assistant with only the known `test_api_brain_builds_one_model_client_for_the_service` failure, ergohub-mcp). The corpus drift found on the way (the email history page, four admin actions without clauses, 48 clauses without questions) is fixed. The policy pages pass axe, keyboard, responsive and dark checks and the policy flow spec on :3020. The :3010 rebuild is deferred until the branches merge, because :3010 is built only from `../Freelance-rag`.

- [x] Full backend suite, frontend Vitest, `pytest knowledge/tests`, `pytest` in `assistant/` and `ergohub-mcp`; rebuild :3010 with all changes; E2E for policy pages; accessibility, responsive and dark-mode check of the policy pages.
- [x] Tick this checklist; suggest `/compact` or a fresh session; the next plan details phase 2.

---

## Goal and anti-goal coverage

| Goal / anti-goal (design §2, amendments) | Covered by |
|---|---|
| G1 versioned policies with clause citations | Tasks 10, 11, 12, 13, 20; citations in phase 2 |
| G2 assistant knows each role's actions and why not (A12: whole platform, per dashboard, strictly by role, manual excluded) | Tasks 5–8, 21, 22, 25; `explain_availability` phase 2 |
| A13 impeccable Greek, English terms only from the glossary, English only on English questions | Task 28; Task 21 glossary check; phase 2 acceptance |
| G3 hybrid retrieval with rerank, measured in Greek | Tasks 23–26; gates phase 2 |
| G4 semantic search and recommendations | Phase 4 (A4 signals) |
| G5 reputation | Phase 4 |
| G6 listing check, report briefing, dashboard | Phases 5, 6; audit Task 14 |
| G7 same capabilities for external MCP clients | Phase 2 tools/resources; bearer JWT (A11) |
| AG existing MCP tool changes name, params, output or behaviour | Task 9 snapshot; phase 2 acceptance |
| AG knowledge service becomes a second entry point | Global constraints; Tasks 15 (no host port, service key), 18 (backend pushes, backend decides audiences) |
| AG audience leakage or rule without citation | Tasks 12, 25 leakage tests; Task 22; phase 2 citation check |
| AG policy describes behaviour not enforced | Task 10 enforcement references; Tasks 19–20 |
| AG invented data or unexplained ranking | Tasks 13 (empty state), 19; phase 4 reasons |
| AG platform breaks when the knowledge service is down | Task 18 startup test; `knowledge.enabled=false` default |
| A7 draft never served, upcoming flagged | Tasks 10, 11, 12, 25 |
| A8 report chat audit; query log redaction | Task 14; phase 2 |
| A10 false abstention gate, frozen test, owner questions | Tasks 23, 24, 26 |
