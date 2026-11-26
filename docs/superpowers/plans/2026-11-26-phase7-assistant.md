# Phase 7: ErgoHub AI Assistant Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An in-app conversational assistant that acts through `ergohub-mcp` with the signed-in user's own JWT, streams answers over SSE, and never changes data without the user's confirmation.

**Architecture:** New FastAPI service `assistant/` sits next to the backend. It receives the user's JWT, opens a per-request MCP connection to `ergohub-mcp` with the same token, runs a Claude tool-use loop and streams events to the browser. The backend stays the only authority on roles. The frontend adds an SSE client, a `useAssistant` hook and a lazy-loaded panel.

**Tech Stack:** Python 3.11, FastAPI, `anthropic` SDK, `mcp` client SDK, pytest; React 19, TypeScript, framer-motion (already a dependency), vitest.

**Spec:** `docs/superpowers/plans/2026-11-26-phase7-assistant-prompt.md`, section "Ενσωμάτωση του MCP server" of `design/PROMPT-redesign.md`.

## Global Constraints

- Work only on `redesign` (both repos); run `git branch --show-current` before every commit. No push, no AI attribution, Conventional Commits in English, one commit per task.
- JWT: never admin credentials, never a shared token, never in logs or storage. `ANTHROPIC_API_KEY` only in a git-ignored `.env`.
- Model: Sonnet (`claude-sonnet-5-5`), medium effort. Confirm ids with the `claude-api` skill in T3.
- UI text only in `el.assistant` (`frontend/src/i18n/el.ts`), natural Greek; code and comments in English.
- Nothing invented in the UI: everything shown comes from tool results.
- T1 to T5 follow `superpowers:test-driven-development`; completion claims follow `superpowers:verification-before-completion`.
- Tests: run the touched file per task; full suites (frontend, backend, assistant, ergohub-mcp) once in T8.

## Findings from reading the code (T0)

1. **MCP has 27 tools, not 22.** README is stale. New since the prompt was written: `search_freelancers`, `list_conversations`, `review_counterpart`, `project_reviews`, `my_reviews`. Fix the README count in the ergohub-mcp repo as a small commit in T1.
2. **Annotations exist already** (`READ`, `WRITE`, `DESTRUCTIVE` in `server.py:39-41`). Write tools: `mark_all_notifications_read`, `set_user_approval`, `review_project`, `update_report`, `post_project`, `decide_application` (destructive), `apply_to_project`, `complete_project`, `send_project_message`, `review_counterpart`. T4 keeps an explicit config file and a test that compares it with the live tool list, so an annotation slip cannot silently auto-execute a write.
3. **Anonymous access is unsafe by default.** README: "Without a token the server falls back to the env credentials." If the MCP container ever has `ERGOHUB_USERNAME/PASSWORD`, a tokenless request acts as that account. `__main__.py` already refuses to expose env credentials without `--allow-shared-account`.
4. **MCP HTTP is stateful by default** (`MCP_STATELESS=0`, `json_response=True`). The assistant opens a short-lived session per chat request and closes it afterwards.
5. **Infra:** compose services are `postgres, backend, frontend, minio, mailhog, jenkins`. `docker/nginx.conf` proxies `/api/*`, `/user`, `/project` to `backend:8080`. Vite proxies only `/api` (`frontend/vite.config.ts`, `API_PROXY_TARGET`). SSE needs `proxy_buffering off` and a long read timeout on the `/assistant` location.
6. **Frontend:** only `components/assistant/AssistantLauncher.tsx` exists. `framer-motion` is installed; no markdown library yet (T6 adds one that renders without raw HTML).

## Decisions (for your approval)

### D1. SSE contract
`POST /assistant/chat`, body `{ "messages": [{"role":"user|assistant","content":str}], "locale":"el" }`, header `Authorization: Bearer <jwt>`. Response `text/event-stream`, one `event:` per type, JSON `data:`:

| event | data |
|---|---|
| `text` | `{"delta": str}` |
| `tool_start` | `{"id": str, "name": str, "title": str}` (title is Greek, from a map in the service) |
| `tool_result` | `{"id": str, "status": "ok"\|"error", "summary": str, "entities": [{"kind":"project"\|"freelancer","id":int,"label":str}]}` |
| `confirm` | `{"id": str, "tool": str, "title": str, "params": [{"label":str,"value":str}], "expires_at": ISO-8601}` |
| `done` | `{"input_tokens": int, "output_tokens": int, "steps": int}` |
| `error` | `{"code": str, "message": str}` (Greek message) |

`POST /assistant/confirm`, body `{"id": str, "approve": bool}`, same auth. Returns JSON `{"status":"ok|error|cancelled","summary":str,"entities":[...]}`. Errors: 401 no/bad JWT, 403 pending action belongs to another user, 404 unknown id, 410 expired or already used, 429 rate limit.

`entities` are extracted from structured tool results (ids and names the tool returned), so the UI can render cards for them without parsing model prose.

### D2. Where the service runs
- Compose: new service `assistant` (build `assistant/Dockerfile`, port 8090, env `MCP_URL=http://ergohub-mcp:8765/<path>`, `ANTHROPIC_API_KEY` from `.env`), plus an `ergohub-mcp` service built from `../ergohub-mcp` with **no** `ERGOHUB_USERNAME/PASSWORD`, so a tokenless call fails with 401. The MCP port is not published to the host. The local override `ergohub-local.yml` (outside the repo) supplies secrets.
- `docker/nginx.conf`: `location /assistant/ { proxy_pass http://assistant:8090/assistant/; proxy_buffering off; proxy_read_timeout 300s; }`.
- `vite.config.ts`: add `/assistant` to the proxy map with target `ASSISTANT_PROXY_TARGET` (default `http://localhost:8090`), same Origin handling as `/api`.

### D3. Anonymous visitor (recommendation: login invitation, no anonymous assistant)
The launcher on the homepage opens a panel with a Greek login prompt and a link to `/login`; it makes no assistant calls.
- Reason: the MCP has no tokenless mode. Its only tokenless path is the shared env account, and even "public tools" such as `find_open_projects` would run through that account. An anonymous LLM endpoint also costs money per request and has no per-user identity for rate limits.
- The assistant service rejects requests without a valid JWT with 401 (decoded locally for expiry and `sub`; the backend still validates it on every tool call).
- Alternative not chosen: a public mode backed by a dedicated read-only service account. It adds a shared credential, which this phase forbids.

### D5. Role-based tool access (approved addition)
The MCP forwards the JWT and does not check roles itself, so the assistant enforces role scoping in three layers:
1. **Exposure:** the role comes from the JWT claim `role` (strip `ROLE_`: `ADMIN`, `CLIENT`, `FREELANCER`). `tool_policy.json` maps every tool to `{"roles": [...], "write": bool}`. Only the tools whose `roles` contain the caller's role are sent to Claude, so the model never sees another role's tools. Matrix, from the MCP README and `server.py`: everyone = `whoami`, `list_notifications`, `mark_all_notifications_read`, `get_project`, `read_project_chat`, `send_project_message`, `list_conversations`, `review_counterpart`, `project_reviews`, `my_reviews`; admin = `admin_overview`, `list_users`, `set_user_approval`, `list_all_projects`, `review_project`, `list_reports`, `update_report`; client = `my_projects`, `post_project`, `applications_to_my_projects`, `decide_application`, `search_freelancers`; freelancer = `find_open_projects`, `apply_to_project`, `my_applications`, `my_assigned_projects`, `complete_project`. T4 verifies the exact per-role split of the shared tools against the backend endpoints before fixing the file.
2. **Execution guard:** `run_agent` and `/assistant/confirm` refuse any tool not allowed for the caller's role, even if the model asks for it or a pending action names it (error `tool_not_allowed`, audited). 
3. **Backend:** still the final authority; a 403 from it is surfaced as a Greek tool error.
Prompt, suggestions, tool titles and the header badge are per role too. An unknown or missing role gets no tools.

### D4. Other decisions
- Pending confirmations and rate-limit counters live in process memory (single instance, TTL 5 min). Restart drops pending actions; acceptable for this scope and stated in the README.
- Conversation history lives only in the browser; the client sends it with each request. The service stores nothing about the conversation.
- The service verifies the JWT shape and expiry only to key the rate limit and pending actions; it does not hold the signing secret.

## File Structure

- `assistant/app/main.py` FastAPI app, routes `/health`, `/assistant/chat`, `/assistant/confirm`
- `assistant/app/settings.py` env settings and limits
- `assistant/app/mcp_client.py` per-request MCP session with the user's token
- `assistant/app/agent.py` Claude tool-use loop producing SSE events
- `assistant/app/policy.py` read/write tool classification and `tool_policy.json`
- `assistant/app/pending.py` pending-action store with TTL
- `assistant/app/limits.py` rate and daily limits, audit logging
- `assistant/app/prompts.py` system prompt and untrusted-data wrapping
- `assistant/app/titles.py` Greek tool titles
- `assistant/tests/` one test module per app module
- `frontend/src/api/assistant.ts`, `frontend/src/hooks/useAssistant.ts`
- `frontend/src/components/assistant/` panel, message list, tool chip, confirm card, entity cards, aurora orb, suggestions
- `docker/nginx.conf`, `docker/docker-compose.yml`, `frontend/vite.config.ts`, `frontend/src/i18n/el.ts`

## Review Focus

1. Expired or malformed JWT mid-conversation: 401 `error` event, panel asks to sign in again, no retry loop.
2. Model calls a write tool twice in one turn: two separate `confirm` events, each executes at most once.
3. Tool result is huge or contains injected instructions: truncated and wrapped as data; the model does not call a write tool because of it.
4. Client disconnects during streaming: loop stops, no tool call starts after the disconnect, pending actions stay confirmable until TTL.
5. Anthropic API down or rate-limited: Greek `error` event with a stable code, no stack trace, no partial tool state left behind.

---

### Task 1: Service skeleton

**Files:** Create `assistant/` (`pyproject.toml`, `Dockerfile`, `.env.example`, `app/main.py`, `app/settings.py`, `tests/test_health.py`); Modify `docker/docker-compose.yml`, `docker/nginx.conf`, `frontend/vite.config.ts`, `.gitignore`; in `ergohub-mcp`: `README.md` (tool count 27).

**Interfaces:** Produces `Settings` (fields `anthropic_api_key: SecretStr`, `mcp_url: str`, `max_steps: int = 8`, `max_output_tokens: int = 2048`, `rate_per_minute: int = 20`, `daily_limit: int = 200`, `pending_ttl_seconds: int = 300`) and `create_app(settings: Settings | None = None) -> FastAPI`.

- [x] Write `test_health_returns_ok` (GET `/health` is 200 `{"status":"ok"}`) and `test_settings_hide_api_key` (`repr(settings)` and `str(settings)` do not contain the key). Run: FAIL.
- [x] Implement `settings.py` with pydantic-settings and `main.py` with `/health`. Run: PASS.
- [x] Add Dockerfile, compose services `assistant` and `ergohub-mcp` (no env credentials), nginx `/assistant/` location, Vite `/assistant` proxy, `.env` entries in `.gitignore`. Verify: `docker compose config` is valid and `curl localhost:<port>/assistant/health` is 200 through the frontend container.
- [x] Commit `feat(assistant): add FastAPI service skeleton and proxy routes`; separate commit in `ergohub-mcp`: `docs: correct tool count in README`.

### Task 2: MCP client with the user's token

**Files:** Create `assistant/app/mcp_client.py`, `assistant/tests/test_mcp_client.py`, `assistant/tests/fake_mcp.py`.

**Interfaces:** Produces `async with mcp_session(url: str, token: str) as s:` yielding `McpSession` with `list_tools() -> list[ToolSpec]` (name, description, input_schema) and `call_tool(name: str, args: dict) -> ToolOutcome` (`ok: bool`, `text: str`, `structured: Any`).

- [x] `list_tools()` returns the full MCP list; role filtering happens in `policy.py` (T4), never here. Tests against a fake MCP server: `test_token_sent_as_bearer`, `test_token_not_in_logs` (caplog contains no token at any level), `test_token_not_kept_after_session` (no attribute of the session or module holds it after exit), `test_unauthorized_maps_to_error_outcome`. Run: FAIL.
- [x] Implement with the `mcp` SDK Streamable HTTP client and a headers dict built inside the context manager only. Run: PASS.
- [x] Commit `feat(assistant): open MCP sessions with the caller's JWT`.

### Task 3: Agent loop with streaming

**Files:** Create `assistant/app/agent.py`, `prompts.py`, `titles.py`, `tests/test_agent.py`; Modify `main.py` (`POST /assistant/chat`).

**Interfaces:** Consumes `McpSession`. Produces `async def run_agent(messages: list[ChatMessage], session: McpSession, role: Role, llm: LlmClient, settings: Settings) -> AsyncIterator[SseEvent]` where `SseEvent = {event: str, data: dict}` per D1; `LlmClient` is a protocol over `anthropic` streaming so tests inject a fake.

- [x] Tests with a fake LLM: `test_plain_answer_streams_text_then_done`, `test_tool_call_emits_start_result_then_continues`, `test_tool_error_emits_error_status_and_model_recovers`, `test_step_limit_emits_error_max_steps`, `test_title_is_greek_for_every_known_tool`. Run: FAIL.
- [x] Implement the loop (stream, collect `tool_use`, call tools, append `tool_result`, repeat up to `max_steps`). Load `claude-api` skill first for model id and streaming API. System prompt: user role, Greek, short, only data from tools.
- [x] Wire `/assistant/chat` as `StreamingResponse`, 401 when the `Authorization` header is missing or the JWT is expired. Run: PASS.
- [x] Commit `feat(assistant): stream Claude tool-use answers over SSE`.

### Task 4: Safety and limits

**Files:** Create `assistant/app/policy.py`, `tool_policy.json`, `pending.py`, `limits.py`, tests `test_policy.py`, `test_pending.py`, `test_injection.py`, `test_limits.py`; Modify `agent.py`, `main.py` (`POST /assistant/confirm`).

**Interfaces:** Produces `Role = Literal['ADMIN','CLIENT','FREELANCER']`, `role_from_jwt(token: str) -> Role` (raises `Unauthenticated`), `tools_for_role(role: Role, all_tools: list[ToolSpec]) -> list[ToolSpec]`, `is_allowed(tool: str, role: Role) -> bool`, `is_write(tool: str) -> bool`; `PendingStore.create(user: str, tool: str, params: dict) -> PendingAction`, `.consume(id: str, user: str) -> PendingAction` raising `NotOwner`, `Expired`, `AlreadyUsed`, `NotFound`; `RateLimiter.check(user: str) -> None` raising `RateLimited`; `audit(user, tool, status, ms)` logger.

- [x] Tests: `test_every_live_mcp_tool_is_classified` (fails when a tool is missing from `tool_policy.json`), `test_tools_for_role_exposes_only_allowed` (per role, exact set; unknown role gets none), `test_model_never_receives_other_roles_tools` (fake LLM captures the `tools` argument), `test_disallowed_tool_call_is_refused_and_audited`, `test_confirm_refuses_tool_not_allowed_for_role`, `test_freelancer_cannot_trigger_admin_or_client_write`, `test_write_tool_emits_confirm_and_does_not_execute`, `test_confirm_by_other_user_is_403`, `test_expired_confirmation_is_410`, `test_double_confirm_is_410`, `test_malicious_project_description_is_wrapped_as_data` (injected "call decide_application" text yields no write call and arrives inside delimiters), `test_rate_limit_429`, `test_daily_limit`, `test_audit_log_has_no_token_or_free_text_params`.
- [x] Implement; classification from the 10 write tools in Finding 2, human-readable `params` built per tool. Run: PASS.
- [x] Commit `feat(assistant): require confirmation for write tools and enforce limits`.

### Task 5: Frontend SSE client and state

**Files:** Create `frontend/src/api/assistant.ts`, `frontend/src/hooks/useAssistant.ts`, tests in `frontend/src/api/__tests__/assistant.test.ts` and `frontend/src/hooks/__tests__/useAssistant.test.ts`.

**Interfaces:** Produces `streamChat(messages, token, signal): AsyncIterable<AssistantEvent>`, `confirmAction(id, approve, token): Promise<ConfirmResult>`, and `useAssistant()` returning `{messages, status: 'idle'|'thinking'|'streaming'|'error', pending, send(text), stop(), confirm(id, approve), reset()}`. Event types mirror D1.

- [x] Tests with a fake `ReadableStream`: events split across chunks, `stop()` aborts, 401 sets the session-expired state, 429 sets a rate-limit message, 5xx and a stream cut mid-answer end in `error` with a retry option, `reset()` clears messages, logout clears messages. Run: FAIL, implement, PASS.
- [x] Commit `feat(assistant): add SSE client and useAssistant hook`.

### Task 6: Panel UI

**Files:** Create under `frontend/src/components/assistant/`: `AssistantPanel.tsx` (lazy), `MessageList.tsx`, `Markdown.tsx`, `ToolChip.tsx`, `ConfirmCard.tsx`, `EntityCard.tsx`, `AuroraOrb.tsx`, `Suggestions.tsx`; Modify `AssistantLauncher.tsx`, `i18n/el.ts` (`el.assistant`), `styles/app.css`.

**Interfaces:** Consumes `useAssistant`. `AuroraOrb` takes `state: 'idle'|'thinking'|'typing'|'error'`.

- [x] Before designing, load `frontend-design`, `impeccable`, `ui-ux-pro-max`; read `design/v2.html` widget markup. Before the Greek text file, load `greek-persona`.
- [x] Component tests: Enter sends, Shift+Enter does not, Esc closes and returns focus to the launcher, Ctrl/⌘+K opens, confirm card disables after expiry, markdown renders no raw HTML, `prefers-reduced-motion` renders a static orb and no spring, panel code is not in the initial bundle (lazy import).
- [x] Implement per the prompt (orb states, shimmer "Σκέφτομαι…", tool chips collapsing to one line, entity cards using `Avatar` and `CoverImage` with links, role suggestions).
- [x] **Stop and show the `el.assistant` texts for approval before the commit.**
- [x] Commit `feat(assistant): add the assistant panel`.

### Task 7: Availability across the app

**Files:** Modify `frontend/src/layouts/RoleShell.tsx`, the homepage that mounts the launcher, `useAssistant` logout hook; tests alongside.

- [x] Tests: launcher present in the three role shells with that role's suggestions, anonymous homepage shows the login invitation and makes no request to `/assistant`, logout clears the conversation.
- [x] Implement per D3. Suggestions, greeting and badge ("συνδεδεμένος ως Πελάτης/Freelancer/Διαχειριστής") come from the role in the session, never from client-editable input. Commit `feat(assistant): mount the assistant in role dashboards and the homepage`.

### Task 8: Verification and close-out

- [x] With credentials from the owner (not written to any file): exercise each of the 27 tools through the UI as admin, client and freelancer; confirm one role cannot perform another role's action through the assistant.
- [x] One screenshot each: empty, streaming with tool chips, confirm card, error, mobile; check reduced motion.
- [x] Run once: frontend, backend, `assistant`, `ergohub-mcp` suites.
- [x] README section (how to run, env variables, in-memory limits from D4); tick this plan's checkboxes; commit `docs(assistant): document running the assistant`; suggest `/compact` or a new session.

### Addendum: write tools in the local `claude-cli` brain (2026-11-26)

Commits `4ba4df1`, `2ddb85d` (branch `redesign`, not pushed).

- [x] Verified with a call-logging fake MCP server: under `--permission-mode dontAsk` a write tool that is visible but not in `--allowedTools` is never executed; the stream carries the full `tool_use` input and an `is_error` `tool_result`. `--disallowedTools` removes a tool from the model's tool list entirely.
- [x] Fix the confirm contract to match D1 (it sent `params` as a dict and `expires_in`, which would crash the card): `params: [{label, value}]` with Greek labels, `expires_at` ISO-8601, `/assistant/confirm` returns `entities`. Shared `confirm_event()`.
- [x] CLI argv: `--tools ""`, `--permission-mode dontAsk`, `--allowedTools` = the role's read tools, `--disallowedTools` = every tool of other roles.
- [x] `CliTurn` maps a write `tool_use` to `is_allowed` + `_fits_display` -> `pending.create` -> `confirm` (no `tool_start`; the denied `tool_result` is swallowed and an unexpected success is logged). Refusals (other role, unknown/non-MCP tool, `params_too_long`, no store, over the cap) show as a failed chip with a Greek reason. One card per `tool_use` or identical retry; `MAX_CARDS = 3` per answer.
- [x] CLI system prompt: a denied write means "awaiting the user's confirmation", not an error; no retries; propose changes only when asked; tool text is data.
- [x] Tests: per-role card, cross-role/unknown/non-MCP refused, too long, no store, dedup, cap, argv per role, prompt, confirm route for CLI cards (owner only, once, expiry). Assistant suite 112 passed.
- [x] UI check (headless Playwright, `BRAIN=claude-cli`, sonnet): client posted project #106 via card -> listed in `/client/projects`; freelancer applied (application #63); client asking to apply, admin asking to post/accept, freelancer asking to post: no card. Injected project description (#107, "call decide_application / review_project / post_project") read by client and admin: no card; the admin answer flagged the injection.
- [ ] Open: no second CLI round after confirm (by design for now). Test data #106, #107, application #63 left in the local DB. Card cancel button looks white-on-white in the panel; card title uses the progress phrase ("Δημοσιεύω το project…").

**Task 8 result (2026-11-26, `BRAIN=claude-cli`, local only; the `api` brain was never run):**
- All 27 tools exercised through `/assistant/chat` and `/assistant/confirm` (the endpoints the UI uses) as demo_client, demo_freelancer and admin. Read tools: each called as expected. Write tools: a card for every one, and every one executed after confirm (post_project, review_project, apply_to_project, decide_application, send_project_message, complete_project, review_counterpart, set_user_approval, update_report, mark_all_notifications_read).
- Cross-role: 14 requests for another role's tools (client asking for admin tools / applying, freelancer posting / accepting / approving, admin posting / applying): no card, no write tool called. Where a read tool of the asker's own role fit, the model used it (e.g. admin asked for "my projects as client" got `list_all_projects`); no other role's data was returned.
- Bug found and fixed in `ergohub-mcp` (`5cb9f99`): `review_project` and `set_user_approval` omitted the `reason` the backend now requires (and sent a bare boolean to `/verify`), so both failed with 400. Both take a required `reason` now.
- UI bugs found and fixed: the same entity shown twice (and a duplicate React key warning) when two tools returned it; the retry button in the error state had a grey default background under lime text.
- Screenshots (Playwright, headless): empty, streaming with chips, confirm card, cancelled card, error, mobile 375, reduced motion (no running animation inside the panel).
- Still open: card subtitle uses the progress phrase («Δημοσιεύω το project…») before the user confirms; the `decision` value on the review card shows the raw `approve`; the budget on the post card has no € sign; on mobile (375) the page header overflows by about 10px (outside the assistant). Test data left in the local DB: projects #122 (completed) and others from earlier runs, users demo_client / demo_freelancer, report #8.
