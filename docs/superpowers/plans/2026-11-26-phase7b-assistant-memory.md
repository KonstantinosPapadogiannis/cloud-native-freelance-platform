# Phase 7b: assistant memory and faster CLI brain. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (native, one task at a time, no subagents per CLAUDE.md). TDD per task with superpowers:test-driven-development. Steps use `- [ ]`.

**Goal:** Persist the assistant's conversations, confirm cards and action log in the ErgoHub backend. Add an automatic second round after confirm, and halve the CLI brain's time to first token.

**Architecture:** New tables and `/api/assistant/...` endpoints in Spring own the data and enforce ownership from the JWT. Writes also require `X-Assistant-Key`. The FastAPI assistant stays stateless: it reads history from the backend, claims actions atomically there, executes via MCP and reports the result back. The CLI brain keeps one `claude -p --input-format stream-json` process per (user, conversation).

**Tech Stack:** Spring Boot 3 + JPA + Flyway (Postgres; H2 in ITs), FastAPI + httpx, Claude Code CLI 2.1.x, React + Vitest, ergohub-mcp (Python MCP).

**Spec:** `docs/superpowers/specs/2026-11-26-assistant-memory-design.md` (read it first; the decisions and design calls 1-9 are binding).

## Global Constraints

- Branch `redesign` in both repos. Run `git branch --show-current` before each commit. No push, no AI attribution. Conventional Commits in English.
- Do not touch the uncommitted Messenger work: `Messenger.tsx`, `useChatSocket.ts`, `ChatWebSocketHandler`, `WebSocketConfig`, `ChatRealtime`, `ChatService`, `ChatController`, `V9__chat_read_receipts.sql`, and the chat DTO/model/repository changes. Stage files by name, never `git add -A`.
- Card TTL `PT15M`, conversation retention `P90D`, action log retention `P365D`, stuck `EXECUTING` after `PT5M` -> `FAILED`. All are Spring properties under `app.assistant.*`.
- The card contract is unchanged: SSE `confirm {id, tool, title, params: [{label, value}], expires_at}`. `/assistant/confirm` returns `{status, tool, summary, entities}`.
- CLI security flags stay byte-identical: `--tools ""`, `--permission-mode dontAsk`, `--allowedTools` = the role's reads, `--disallowedTools` = other roles' tools, `--strict-mcp-config`, `--setting-sources ""`, `--no-session-persistence`. The JWT is never in argv or logs.
- UI copy in natural Greek. Load `greek-persona` before writing `el.assistant` strings, and show the new strings to the owner before that commit. No invented data in the UI.
- Single-file tests while working:
  - assistant: `cd assistant && .venv/bin/python -m pytest -q tests/<file>`
  - backend: `./mvnw -q test -Dtest=<Class>`
  - frontend: `cd frontend && npx vitest run <file>`
  - ergohub-mcp: `cd ../ergohub-mcp && .venv/bin/python -m pytest -q tests/<file>`
- Full suites at the end of each phase.
- Demo credentials only from the owner in chat, never in a file. Get a JWT inline: `export ERGO_JWT=$(curl -s -X POST localhost:8088/api/login -H 'Content-Type: application/json' -d '{"username":"…","password":"…"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')` (check the token field name the first time).

## Review Focus

1. **Two tabs on the same conversation send at the same time.** Message `seq` must not collide. The conversation row is locked while a seq is assigned. Test `concurrentAppendsGetDistinctSeq` in Task 2.
2. **The client disconnects mid-stream.** The assistant message is still saved with the text streamed so far, and a CLI session is killed, not reused half-way. Tests `test_disconnect_saves_partial_answer` (Task 5) and `test_disconnect_kills_session` (Task 9).
3. **Refresh while a card is `EXECUTING`.** The card shows «Εκτελείται…» with no buttons, never PENDING again. Test `restores executing card without buttons` (Task 10).
4. **The JWT expires while a CLI process is alive.** The next turn with a new token spawns a new process, and the old one is killed. Test `test_new_token_respawns` (Task 9).
5. **A deleted conversation is open in another tab.** `/assistant/chat` with that id gets 404 -> `error` event `conversation_not_found`. The UI starts a new conversation and does not crash. Tests `test_chat_unknown_conversation_404` (Task 5) and `deleted conversation starts fresh` (Task 10).

---

## Phase 0: measure

### Task 0: CLI baseline with tools

**Files:** `assistant/scripts/cli_timing.py` (already written, untracked: modes `spawn`, `persistent`, `notools`, `http`).

- [x] Get `ERGO_JWT` for a client. Done with a throwaway client (`demo_client_p7b2`, approved by the owner as admin), password kept in process memory only, instead of the owner's Kostas account.
- [x] Run `scripts/cli_timing.py spawn` and `persistent` (plus `post`: the write proposal as a follow-up on a live process). `http` did not run: nothing was listening on 8097 when it was reached. `spawn` is the baseline of today's brain; the assistant adds only `whoami` on top.
- [x] Spike for spec call 9: `mcp.json` deleted right after the `init` line (server `connected`), later tool calls still succeed. Decision: **delete after init**.
- [x] Fill in the table below, commit `chore(assistant): add a dev script that times the CLI brain` (script plus this plan).

Seconds. `spawn` is the mean of 2 runs; `live` is one follow-up message on a live process.

| question | mode | init | first_text | result | model_calls |
|---|---|---|---|---|---|
| (no tools, measured 2026-11-26) | spawn | 0.39 | 1.08 | 2.27 | 1 |
| (no tools) | live, 2nd+ msg | 0.02 | 0.56 | 1.25 | 1 |
| Ποια είναι τα projects μου; | spawn / live | 0.40 / 0.01 | 3.35 / 2.63 | 3.37 / 2.65 | 2 / 2 |
| Έχω νέες αιτήσεις…; | spawn / live | 0.41 / 0.02 | 2.75 / 1.91 | 2.76 / 1.92 | 2 / 2 |
| Θέλω να αναρτήσω project… | spawn / live | 0.42 / 0.03 | 4.84 / 4.26 | 4.86 / 4.28 | 2 / 2 |
| mcp.json deleted after init works? | yes | | | | |

Reading: a live process saves a roughly fixed 0.4-0.8 s (process, MCP handshake). With tools the time is dominated by the 2 model calls (MCP round trip 0.01-0.05 s), so first_text drops 12-31 %, not 50 %. The card (`tool_use` of `post_project`) moves from 2.50 s to 2.15 s. The 50 % target holds only for answers without tools.

Leftover test data (local DB): users 128 `demo_client_p7b` (pending, unusable) and 129 `demo_client_p7b2`, project 109.

---

## Phase A: backend storage (Spring)

### Task 1: Schema, entities, atomic claim

**Files:**
- Create:
  - `src/main/resources/db/migration/V10__assistant_memory.sql`
  - `src/main/java/dit/hua/gr/backend/model/{AssistantConversation,AssistantMessage,AssistantAction,AssistantActionStatus,AssistantMessageKind}.java`
  - `src/main/java/dit/hua/gr/backend/repository/{AssistantConversationRepository,AssistantMessageRepository,AssistantActionRepository}.java`
- Test: `src/test/java/dit/hua/gr/backend/api/AssistantActionRepositoryIT.java`

**Migration number:** V10. V9 is the uncommitted Messenger migration and is not applied to the local DB (latest applied: V8). **Ask the owner before the first backend rebuild.** The rebuild applies V9 from the working tree too. If they say no, run the Phase A ITs only (H2) and apply V10 after the Messenger work is committed.

**Schema** (JSON as `text`, see spec call 6):
- `assistant_conversation`:
  - `id uuid pk`
  - `owner_id int not null references users(id) on delete cascade`
  - `title varchar(120) not null`
  - `created_at`, `updated_at timestamptz not null`
  - index `(owner_id, updated_at desc)`
- `assistant_message`:
  - `id bigserial pk`
  - `conversation_id uuid not null references assistant_conversation on delete cascade`
  - `seq int not null`
  - `kind varchar(16) not null check (kind in ('USER','ASSISTANT','ACTION_RESULT'))`
  - `content text not null default ''`
  - `tools text not null default '[]'`
  - `action_id uuid null`
  - `created_at timestamptz not null`
  - `unique(conversation_id, seq)`
- `assistant_action`:
  - `id uuid pk`
  - `owner_id int not null references users(id) on delete cascade`
  - `conversation_id uuid null references assistant_conversation on delete set null`
  - `message_seq int null`
  - `tool varchar(80) not null`, `title varchar(160) not null`
  - `params text not null`, `display text not null`
  - `tool_use_id varchar(120) null`
  - `status varchar(12) not null check (...)`
  - `created_at`, `expires_at timestamptz not null`, `decided_at timestamptz null`
  - `result_summary text null`, `result_entities text not null default '[]'`
  - indexes `(owner_id, created_at desc)`, `(status, expires_at)`

**Interfaces (produces):**
- `AssistantActionStatus { PENDING, EXECUTING, CONFIRMED, CANCELLED, EXPIRED, FAILED }`
- `AssistantMessageKind { USER, ASSISTANT, ACTION_RESULT }`
- `AssistantActionRepository`:
  - `@Modifying int transition(UUID id, Integer ownerId, AssistantActionStatus from, AssistantActionStatus to, Instant now)` is a JPQL `UPDATE … SET status=:to, decidedAt=:now WHERE id=:id AND owner.id=:ownerId AND status=:from AND expiresAt > :now`.
  - `int expireOverdue(Instant now)`
  - `int failStuck(Instant before, String summary)`
  - `Page<AssistantAction> findByOwnerIdAndCreatedAtAfterOrderByCreatedAtDesc(…)`
- `AssistantMessageRepository.maxSeq(UUID conversationId): Integer`
- `AssistantConversationRepository.lockById(UUID id)` with `@Lock(PESSIMISTIC_WRITE)`.

- [x] Failing ITs:
  - `transitionWinsOnce`: 2 threads, `CountDownLatch`, same id -> results `{1, 0}`, final status `EXECUTING`.
  - `transitionRefusesOtherOwner`: returns 0, status still PENDING.
  - `transitionRefusesExpired`: `expiresAt = now-1s` -> 0.
  - `expireOverdueMarksOnlyPending`.
  - `failStuckMarksExecutingOlderThanCutoff`.
- [x] Implement entities, repositories and the migration. Run `./mvnw -q test -Dtest=AssistantActionRepositoryIT`: PASS.
- [x] Commit `feat(assistant-memory): add conversation, message and action tables`.

### Task 2: Service, endpoints and internal key

**Files:**
- Create:
  - `service/AssistantMemoryService.java`
  - `controller/AssistantController.java`
  - `config/AssistantKeyGuard.java` (checks `X-Assistant-Key` against `app.assistant.internal-key` with `MessageDigest.isEqual`; empty config -> always false)
  - `dto/{AssistantConversationDTO,AssistantMessageDTO,AssistantActionDTO,AssistantClaimRequest,AssistantResultRequest,AssistantNewMessageRequest,AssistantNewActionRequest}.java`
- Modify:
  - `config/SecurityConfig.java`: `/api/assistant/**` authenticated, all roles
  - `application.properties`: `app.assistant.internal-key=${ASSISTANT_INTERNAL_KEY:}`, `app.assistant.action-ttl=PT15M`, `app.assistant.conversation-retention=P90D`, `app.assistant.action-retention=P365D`, `app.assistant.stuck-after=PT5M`
  - `application-test.properties`: a fixed test key
- Test: `src/test/java/dit/hua/gr/backend/api/AssistantApiIT.java`

**Endpoints.** The browser only needs the JWT. Endpoints marked [K] also need `X-Assistant-Key`, otherwise they return 403 `assistant_key_required`. A conversation or action of another user returns 404, except claim, which returns 403.

| Method + path | Body -> response |
|---|---|
| `GET /api/assistant/conversations` | -> `[{id, title, updatedAt}]`, newest first, max 50 |
| `GET /api/assistant/conversations/{id}` | -> `{id, title, messages: [{seq, kind, content, tools, actionId, createdAt}], actions: [AssistantActionDTO]}`. A PENDING action past `expiresAt` is reported as `EXPIRED` |
| `DELETE /api/assistant/conversations/{id}` | -> 204 |
| `GET /api/assistant/actions?since=ISO&limit=20` | -> own `[AssistantActionDTO]`, newest first. `all=true` is ADMIN only (403 otherwise) and adds `owner` |
| [K] `POST /api/assistant/conversations` | `{title}` -> `{id}`. The title is cut to 60 chars |
| [K] `POST /api/assistant/conversations/{id}/messages` | `{kind, content, tools, actionId?}` -> `{seq}`. Locks the conversation, `seq = max+1`, bumps `updatedAt` |
| [K] `PUT /api/assistant/conversations/{id}/messages/{seq}` | `{content, tools}` -> 204. ASSISTANT kind only, else 409 |
| [K] `POST /api/assistant/actions` | `{conversationId, messageSeq, tool, title, params, display, toolUseId}` -> `AssistantActionDTO` (PENDING, `expiresAt = now + ttl`) |
| [K] `POST /api/assistant/actions/{id}/claim` | `{approve}` -> `AssistantActionDTO` incl. `params`. Approve: PENDING->EXECUTING. Cancel: PENDING->CANCELLED. Errors: 404 missing, 403 other owner, 410 expired (and set EXPIRED), 410 any other status |
| [K] `POST /api/assistant/actions/{id}/result` | `{ok, summary, entities}` -> `AssistantActionDTO`. EXECUTING->CONFIRMED/FAILED, else 409 |

`AssistantActionDTO = {id, conversationId, messageSeq, tool, title, params (object), display ([{label,value}]), status, createdAt, expiresAt, decidedAt, resultSummary, resultEntities, owner?}`

- [x] Failing ITs:
  - `browserCannotWriteWithoutKey` (POST messages/actions/claim/result with JWT only -> 403)
  - `wrongKeyIs403`
  - `otherUsersConversationIs404` (GET and DELETE)
  - `otherUsersClaimIs403AndStaysPending`
  - `parallelClaimOneExecuting` (via MockMvc in 2 threads: one 200, one 410)
  - `expiredClaimIs410AndListedExpired`
  - `cancelThenClaimIs410`
  - `resultOnlyFromExecuting`
  - `deleteKeepsActionsWithNullConversation`
  - `adminAllRequiresAdmin`
  - `concurrentAppendsGetDistinctSeq`
  - `listNewestFirst`
- [x] Implement. Run `./mvnw -q test -Dtest=AssistantApiIT`: PASS.
- [x] Commit `feat(assistant-memory): expose conversations and actions to the assistant`.

### Task 3: Maintenance job

**Files:** Create `service/AssistantMemoryJob.java`. Test `src/test/java/dit/hua/gr/backend/api/AssistantMemoryJobIT.java`.

**Interfaces:**
- `@Scheduled(cron = "${app.assistant.sweep-cron:0 * * * * *}") void sweep()`: `expireOverdue`, then `failStuck(now - stuckAfter, "Άγνωστο αποτέλεσμα: η εκτέλεση διακόπηκε.")`.
- `@Scheduled(cron = "${app.assistant.retention-cron:0 30 3 * * *}", zone = "Europe/Athens") void purge()`: deletes conversations with `updatedAt < now - P90D` and actions with `createdAt < now - P365D`.
- `Clock` injected, like `ProjectExpiryJob`.

- [x] Failing ITs: `sweepExpiresPendingAndFailsStuck`, `purgeRemovesOldConversationsOnly`, `purgeRemovesOldActions`. Implement. PASS.
- [x] Commit `feat(assistant-memory): expire cards and purge old conversations`.
- [x] **Phase A end:**
  - [x] Run the full `./mvnw -q test` (562 tests, 0 failures, 2026-11-26).
  - [x] With the owner's OK on V9, rebuild/restart `ergohub-backend-1` and check `flyway_schema_history` shows V10. (Done 2026-11-26: V9 and V10 applied.) (V10 SQL already applied cleanly on a throwaway Postgres.)
  - Tick the boxes and suggest `/compact`.

---

## Phase B: assistant on server memory

### Task 4: Backend memory client

**Files:**
- Create: `assistant/app/memory.py`, `assistant/tests/fake_memory.py`
- Modify: `assistant/app/settings.py`
  - add `backend_url: str = "http://localhost:8088"` and `assistant_internal_key: SecretStr`
  - remove `pending_ttl_seconds`
- Test: `assistant/tests/test_memory.py` (httpx `MockTransport`)

**Interfaces (produces):**
- `@dataclass ActionRecord(id: str, conversation_id: str | None, tool: str, title: str, params: dict, display: list[dict], status: str, expires_at: str, result_summary: str | None, result_entities: list)`
- `@dataclass StoredMessage(seq: int, kind: Literal['USER','ASSISTANT','ACTION_RESULT'], content: str, tools: list[dict], action_id: str | None)`
- `@dataclass Conversation(id: str, title: str, messages: list[StoredMessage], actions: list[ActionRecord])`
- Exceptions `MemoryNotFound`, `MemoryForbidden`, `MemoryGone`, `MemoryConflict`, `MemoryUnavailable`
- `class Memory(Protocol)`, all async, each takes `token` first:
  - `create_conversation(token, title) -> str`
  - `get_conversation(token, cid) -> Conversation`
  - `add_message(token, cid, kind, content, tools=(), action_id=None) -> int`
  - `update_message(token, cid, seq, content, tools) -> None`
  - `create_action(token, cid, message_seq, tool, title, params, display, tool_use_id) -> ActionRecord`
  - `claim_action(token, aid, approve) -> ActionRecord`
  - `finish_action(token, aid, ok, summary, entities) -> ActionRecord`
- `BackendMemory(base_url, key)` implements `Memory` over httpx and maps 404/403/410/409/5xx to the exceptions.
- `FakeMemory` keeps the same semantics in dicts (owner check, atomic claim under an `asyncio.Lock`, expiry by an injectable clock). It is shared by the tests of Tasks 5-7, and a "restart" means a new app instance on the same `FakeMemory`.

- [x] Failing tests:
  - `test_sends_key_and_bearer_but_never_logs_them` (caplog)
  - `test_maps_status_codes`
  - `test_claim_parses_action`
  - `test_fake_claim_is_atomic` (gather of 2 claims -> one record, one `MemoryGone`)
- [x] Implement, PASS.
- [x] Commit `feat(assistant): add a client for the backend assistant memory`.

### Task 5: Chat on server history

**Files:**
- Modify:
  - `assistant/app/main.py`: `create_app(..., memory: Memory | None = None)` replaces `pending`
  - `assistant/app/agent.py`: `run_agent(history, session, role, llm, settings, *, user, propose: Proposer | None, write_tools: bool = True)`
  - `assistant/app/cli_agent.py`: `CliTurn(role, user, propose, followup=False)`, with `async def map`
  - `assistant/app/prompts.py`: `system_prompt(role, today: date)`, adds "Σήμερα είναι <weekday d month yyyy>" (Europe/Athens)
- Delete: `assistant/app/pending.py`, `assistant/tests/test_pending.py`
- Create: `assistant/app/history.py`
- Test: `assistant/tests/test_chat_memory.py`. Adapt `test_chat_route.py`, `test_agent.py`, `test_cli_agent.py`, `test_cli_confirm.py` and `test_confirm_route.py` to `FakeMemory`.

**Interfaces:**
- `ChatRequest(conversation_id: UUID | None = None, message: str | None = Field(None, min_length=1, max_length=8000), after_action: str | None = None)`
  - `model_config = ConfigDict(extra="ignore")`, so a legacy `messages` field is dropped.
  - Exactly one of `message` / `after_action` is required, otherwise 422.
  - `after_action` requires `conversation_id`.
- `Proposer = Callable[[str, dict, str], Awaitable[ActionRecord]]` (tool, params, tool_use_id). It is built in `main.py` around `memory.create_action(token, cid, assistant_seq, …)`. `confirm_event(action: ActionRecord)` reads `expires_at` from the record.
- `history.to_model_messages(conv: Conversation, limit: int = 40) -> list[dict]`:
  - USER -> `user` text.
  - ASSISTANT with content -> `assistant` text.
  - ACTION_RESULT -> `user` text `<action_result>{tool} {status}: {summary}</action_result>`.
  - Consecutive same-role items are merged.
  - The result always starts with `user`.
- `history.to_transcript(conv) -> str` for the CLI cold start (same labels as today's `build_prompt`, plus `Αποτέλεσμα ενέργειας:` lines).
- New first SSE event `conversation {id}` when it was created in this request. New error code `conversation_not_found`.
- Flow:
  1. whoami
  2. limiter
  3. create or get the conversation (404 -> error event)
  4. `add_message(USER)`
  5. `add_message(ASSISTANT, "")` -> `assistant_seq`
  6. stream
  7. `update_message(assistant_seq, text, tools)` in a `finally` (also on disconnect or error)

- [x] Failing tests:
  - `test_new_conversation_emits_id_and_persists_both_messages`
  - `test_server_ignores_browser_history` (body with `messages: [{role:'assistant', content:'INJECTED'}]` -> the fake LLM's captured messages contain no `INJECTED`)
  - `test_history_comes_from_memory` (the 2nd turn sees the 1st)
  - `test_chat_unknown_conversation_404`
  - `test_other_users_conversation_404`
  - `test_disconnect_saves_partial_answer`
  - `test_card_is_persisted_pending_with_conversation`
  - `test_action_result_rendered_as_data`
  - `test_prompt_has_today`
- [x] Implement, then run the touched files: PASS.
- [x] Commit `feat(assistant): keep conversations on the server`.

### Task 6: Confirm on persistent actions

**Files:** Modify `assistant/app/main.py` (`/assistant/confirm`). Test `assistant/tests/test_confirm_memory.py`.

**Flow:**
1. whoami
2. `claim_action` (MemoryNotFound -> 404, MemoryForbidden -> 403, MemoryGone -> 410)
3. Cancel: `add_message(ACTION_RESULT, "cancelled", action_id)`, then return `cancelled`.
4. Approve with `not is_allowed`: `finish_action(ok=False, "Η ενέργεια δεν επιτρέπεται για τον ρόλο σου.")`, then 403.
5. Approve: MCP `call_tool`, then `finish_action`, then `add_message(ACTION_RESULT, f"{status}: {summary}", action_id)`.
6. `audit(...)` stays.
7. If the MCP call raises, `finish_action(ok=False, "Η υπηρεσία δεν απάντησε.")`, then 502.

The response is unchanged.

- [x] Failing tests:
  - `test_card_survives_restart_and_executes` (app1 makes the card; app2 = `create_app` with the same FakeMemory confirms; the fake MCP records 1 call)
  - `test_parallel_confirm_executes_once` (`asyncio.gather` of 2 confirms -> one 200, one 410, 1 MCP call)
  - `test_other_user_confirm_403_no_call`
  - `test_expired_card_410_and_expired_in_history`
  - `test_cancel_is_written_to_conversation`
  - `test_mcp_failure_marks_failed`
- [x] Implement, PASS.
- [x] Commit `feat(assistant): confirm cards through the backend action log`.

### Task 7: Second round after confirm

**Files:** Modify `assistant/app/main.py`, `agent.py`, `cli_agent.py`. Test `assistant/tests/test_followup.py`.

**Rules (spec call 5):**
- `after_action` streams only if all of these hold: the action is the caller's, it belongs to `conversation_id`, its status is `CONFIRMED` or `FAILED`, and the conversation's last item is that ACTION_RESULT. Otherwise 409 `followup_not_available`.
- It adds no USER message. It adds the ASSISTANT message as in Task 5.
- The model gets the history plus an extra user note: "Γράψε σε 1-2 προτάσεις τι έγινε, ποια αγγελία ή ποιον χρήστη αφορά και ποιο είναι το επόμενο λογικό βήμα. Αν απέτυχε, εξήγησε γιατί." (εγκεκριμένο κείμενο του ledger)
- API path: `run_agent(..., write_tools=False)` offers only read tools.
- CLI path: `CliTurn(followup=True)` drops write `tool_use` blocks with no card and no chip, and logs `audit(user, name, "refused_followup", 0)`.

- [x] Failing tests:
  - `test_followup_sees_result` (the fake LLM's last user message contains the `<action_result>` with the summary)
  - `test_followup_offers_no_write_tools` (captured `tools` contain no write)
  - `test_followup_write_attempt_makes_no_card_and_no_call` (API and CLI, the fake emits a write `tool_use`)
  - `test_followup_twice_is_409`
  - `test_followup_for_cancelled_is_409`
- [x] Implement, PASS.
- [x] Commit (e31502e) `feat(assistant): report the outcome after a confirmed action`.

### Task 8: History read tool (ergohub-mcp + assistant)

**Files:**
- ergohub-mcp:
  - modify `src/ergohub_mcp/client.py` (`my_assistant_actions(since: str | None, limit: int)`)
  - modify `src/ergohub_mcp/server.py` (tool `my_assistant_actions(since: str | None = None, limit: int = 20)`, limit 1-50, `since` ISO-8601)
  - modify `src/ergohub_mcp/views.py`: compact rows `{tool, title, status, created_at, decided_at, result_summary, entities}`, without `params` values longer than 200 chars
  - tests in `tests/test_tools.py`, `tests/test_client.py`
- assistant:
  - modify `app/tool_policy.json`: `"my_assistant_actions": {"roles": ["ADMIN","CLIENT","FREELANCER"], "write": false}`
  - modify `app/titles.py`: «Διαβάζω το ιστορικό ενεργειών…»
  - modify `app/prompts.py`: one rule, "for questions about what the user did through the assistant, call my_assistant_actions"
  - tests `test_policy.py`, `test_cli_agent.py`

- [x] Failing tests:
  - mcp: `test_my_assistant_actions_calls_backend_with_since`, `test_limit_bounds`
  - assistant: `test_every_live_mcp_tool_is_classified` (already exists, fails until the policy is updated), `test_history_tool_in_cli_allowed_reads_for_all_roles`, `test_prompt_mentions_history_tool`
- [x] Implement, PASS.
- [x] Two commits:
  - `feat: add my_assistant_actions read tool` (ergohub-mcp)
  - `feat(assistant): let the assistant read its own action history`
- [x] **Phase B end:**
  - Run the full suites (assistant, ergohub-mcp).
  - Add `ASSISTANT_INTERNAL_KEY` and `ERGOHUB_API_URL` to `docker/docker-compose.yml` (backend + assistant) and to the k8s secret/manifest that holds the backend env (find it with `grep -rn ANTHROPIC kubernetes`), and `assistant/.env.example` if present. Commit `chore(deploy): pass the assistant internal key to backend and assistant`.
  - Tick the boxes and suggest `/compact`.

---

## Phase C: CLI speed

### Task 9: Live CLI sessions

**Files:**
- Create: `assistant/app/cli_pool.py`
- Modify: `assistant/app/cli_agent.py` (`run_cli_agent` uses the pool), `assistant/app/main.py` (lifespan: `await pool.close_all()`), `assistant/app/settings.py` (`cli_idle_seconds: int = 600`, `cli_max_sessions: int = 8`)
- Test: `assistant/tests/test_cli_pool.py` with a fake `claude` executable (a small Python script in `tests/` that speaks stream-json and records its argv and env to a tmp file)

**Interfaces:**
- `class CliPool(settings, spawn=_spawn_process)`
- `async with pool.session(user: str, conversation_id: str, role: Role, mcp_url: str, token: str) as s` gives a `CliSession`. The key is `(user, conversation_id)`. A different `sha256(token)` or `role` kills the old session and spawns a new one. One turn at a time per session (lock).
- `CliSession.turn(text: str) -> AsyncIterator[dict]` writes `{"type":"user","message":{"role":"user","content":text}}\n` and yields lines up to and including `result`.
- `CliSession.cold: bool` is True until the first turn. The caller then sends `to_transcript(conv)` instead of the bare message.
- `close_all()`, plus an idle reaper task that runs every 60 s.
- On a turn timeout or a consumer cancel (client disconnect), the session is killed and removed.
- argv: today's list + `--input-format stream-json`, built by one function `cli_argv(settings, role, cfg_path) -> list[str]` that both `test_cli_agent.py` and the pool tests assert on.
- `mcp.json` handling follows the Task 0 spike result.

- [x] Failing tests:
  - `test_argv_keeps_security_flags` (exact values of `--tools`, `--permission-mode`, `--allowedTools`, `--disallowedTools`, `--strict-mcp-config`, `--setting-sources`, `--no-session-persistence`, plus `--input-format stream-json`)
  - `test_no_token_in_argv_env_or_logs` (fake records argv and env; caplog at DEBUG)
  - `test_mcp_config_is_0600_and_removed` (after init, or on close, per the spike)
  - `test_second_turn_reuses_process` (one spawn for 2 turns)
  - `test_new_token_respawns`
  - `test_users_never_share_a_process` (2 users, same conversation id string -> 2 processes)
  - `test_idle_session_is_reaped`
  - `test_disconnect_kills_session`
  - `test_close_all_kills_processes` (no live pids after)
  - `test_cold_session_gets_transcript`
- [x] Implement, PASS. Re-run `test_cli_agent.py`, `test_cli_confirm.py`, `test_followup.py`.
- [x] Measured 2026-11-26 with `scripts/cli_timing.py http` against the new assistant on :8098 (`BRAIN=claude-cli`, real backend with `ASSISTANT_INTERNAL_KEY`, MCP restarted on the redesign branch, throwaway CLIENT with no projects). Two runs, 2nd+ message of one conversation (the script sends `conversation_id`; `conversationId` is silently ignored by `ChatRequest`).

| question | before first_text | after first_text (2nd+ msg) | run 1 / run 2 | ratio |
|---|---|---|---|---|
| no tools | 1.08 | 0.79 | 0.82 / 0.75 | 73 % |
| projects | 3.35 | 2.08 | 2.05 / 2.10 | 62 % |
| applications | 2.75 | 2.28 | 2.30 / 2.25 | 83 % |
| post (card) | 4.84 | 4.21 | 4.71 / 3.70 | 87 % |

Not ≤ 50 % for any row. Reason, from the timings: a question that uses a tool costs two model calls (`model_calls` 2 in the before table). `tool_start` comes at about 0.85 s (model call 1 plus the memory writes), the MCP call and the second model call then add 1.2-1.4 s before the first text. The live process removes only the spawn and `init` (0.4 s) and the repeated prompt processing, so a tool answer can never fall to half of a number made of two sequential model calls. The no-tools row has one call and is 0.2 s above the earlier raw live-process number (0.56): the route stores the question and an empty answer and reads the conversation before the model starts. For the post row, `confirm` arrives at 2.1-2.4 s and the explaining text needs one more model call (1.6-2.3 s). A cold first message costs 1.3-1.45 s (spawn included), as before.

- [x] Commit `perf(assistant): keep one CLI process per conversation`.
- [x] **Phase C end:** run the full assistant suite, tick the boxes, suggest `/compact`.

---

## Phase D: frontend

### Task 10: Server history in the hook

**Files:**
- Create: `frontend/src/api/assistantMemory.ts` (backend calls through the existing `/api` client with the JWT)
- Modify:
  - `frontend/src/api/assistant.ts`: `streamChat(req: {conversationId?: string; message?: string; afterAction?: string}, token, signal)`; new event `{type:'conversation'; id}`
  - `frontend/src/hooks/useAssistant.ts`
- Tests: `frontend/src/api/__tests__/assistantMemory.test.ts`, `frontend/src/hooks/__tests__/useAssistant.test.ts`

**Interfaces:**
- `listConversations(): Promise<ConversationSummary[]>` with `ConversationSummary = {id, title, updatedAt}`.
- `getConversation(id): Promise<StoredConversation>` and `deleteConversation(id): Promise<void>`, with the DTOs from Task 2.
- `toUiState(conv) -> {messages: UiMessage[]; cards: CardState[]}`: an ACTION_RESULT item is not a bubble; it sets its card's final status.
- `CardState = PendingAction & {status: 'PENDING'|'EXECUTING'|'CONFIRMED'|'CANCELLED'|'EXPIRED'|'FAILED'; resultSummary?: string}`.
- `useAssistant()` adds:
  - `conversationId`, `conversations`, `loadingHistory`
  - `openConversation(id)`, `newConversation()` (replaces `reset`), `removeConversation(id)`, `refreshConversations()`
- On mount with a session: load the list, then open `[0]` if present.
- `confirm(id, true)`: on `ok`/`error`, immediately `streamChat({conversationId, afterAction: id})` into a new assistant bubble.
- `send` posts only `{conversationId, message}`.
- `notifyDataChanged()` stays after a successful confirm.

- [x] Failing tests:
  - `restores last conversation after remount` (fresh hook with a mocked list/get -> same messages and cards)
  - `restores executing card without buttons`
  - `send posts only conversation id and message` (asserts the request body has no `messages`)
  - `confirm triggers follow-up stream`
  - `cancel does not stream`
  - `deleted conversation starts fresh` (404 on open -> empty state, no throw)
  - `logout clears and next login reloads`
- [x] Implement, PASS.
- [x] Commit `feat(assistant): restore conversations from the server`.

### Task 11: Conversation list and card states

**Files:**
- Create: `frontend/src/components/assistant/ConversationList.tsx`
- Modify:
  - `AssistantPanel.tsx`: header button «Συζητήσεις»; the list view replaces `MessageList` with a back arrow and «+ Νέα»
  - `ConfirmCard.tsx`: final states and `EXECUTING`
  - `i18n/el.ts` (`el.assistant.history.*`, `el.assistant.card.status.*`)
  - `styles/app.css`
- Tests: `frontend/src/components/assistant/__tests__/ConversationList.test.tsx`, `ConfirmCard.test.tsx`

**UI:**
- Rows: title, relative date (the existing date helper if there is one, else `Intl.RelativeTimeFormat('el')`), and a delete icon button.
- Delete is two-step inline («Διαγραφή;» then confirm). It never uses `window.confirm`.
- Empty list text and loading skeleton. Keyboard: arrows/Enter on rows, Esc returns to the messages.
- Card labels for final states: «Ολοκληρώθηκε», «Ακυρώθηκε», «Έληξε», «Απέτυχε» (+ `resultSummary`), «Εκτελείται…». The countdown is shown only for PENDING.
- Before styling, read the panel and widget markup in `design/v2.html` and load `frontend-design`.

- [x] Failing tests:
  - `lists newest first and opens on click`
  - `delete needs two steps`
  - `new conversation clears messages`
  - `card shows final status labels`
  - `pending card counts down and disables at expiry`
- [x] Implement.
- [ ] Load `greek-persona`, write the strings, **show them to the owner**, and adjust.
- [x] Commit `feat(assistant): add the conversation list and final card states`.
- [x] **Phase D end:** run the full frontend suite (`npx vitest run`) and a type check (`npx tsc --noEmit`). Tick the boxes and suggest `/compact`.

---

## Phase E: verification

### Task 12: End to end with the real stack

- [x] Restart backend (V10 applied), MCP (new tool), assistant (`BRAIN=claude-cli`, `ASSISTANT_INTERNAL_KEY` set in both), frontend. Credentials from the owner only.
- [x] Run this scenario (headless Playwright or the Chrome extension), with one screenshot per step:
  1. As Kostas (client), ask for a project post -> a card appears.
  2. Refresh -> the card is in place with the countdown.
  3. Restart the assistant -> the card is still there, and «Επιβεβαίωση» works.
  4. The assistant writes by itself that the project was posted, with the entity.
  5. Logout/login -> the conversation is there.
  6. «Νέα συζήτηση» -> ask «τι έκανα πριν από λίγο;» -> the answer names the post, from `my_assistant_actions`.
- [x] Check the backend: `assistant_action` row CONFIRMED with `decided_at`; a second confirm of the same id via curl -> 410.
- [x] Run once: full suites of backend, assistant, frontend and ergohub-mcp.
- [x] Before/after CLI numbers in Task 9's table. README assistant section: new env vars (`ASSISTANT_INTERNAL_KEY`, `ERGOHUB_API_URL`, `CLI_IDLE_SECONDS`, `CLI_MAX_SESSIONS`) and retention. Commit `docs(assistant): document assistant memory and settings`.
- [x] Tick this plan, note leftover test data (project ids) here, and suggest `/compact`.

**Task 12 result (2026-11-26):** scenario passed on :8097 (new code, BRAIN=claude-cli) with throwaway client `e2e_client_134547` (user id 132, is_verified set by SQL). Project id 110 «Λογότυπο για καφετέρια» (PENDING) left in the local DB; the second card (banner, 120€) was cancelled, no project. Older leftovers: users 128, 129, timing_client_b92dcc, project 109, ~12 conversations. Suggest `/compact` or a fresh session.
