# Assistant memory and faster CLI brain: design

Date: 2026-11-26. Branch `redesign`. Plan: `docs/superpowers/plans/2026-11-26-phase7b-assistant-memory.md`.

## Intent

Today the assistant forgets everything: the conversation lives only in React state, confirm cards live in an
in-memory dict (TTL 300 s), and the model never learns whether a confirmed action ran. The owner wants the
assistant to remember conversations, cards and every action it performed, across refresh, assistant restart and
logout/login. After a confirmation the assistant reports the outcome by itself. The local CLI brain also has to
feel faster.

## Goals

- Persistent confirm cards with states `PENDING`, `EXECUTING`, `CONFIRMED`, `CANCELLED`, `EXPIRED`, `FAILED`.
  Atomic consume: one execution under a double click, two tabs or a restart mid-way.
- Persistent conversations per user (user and assistant messages, tool chips with entities, cards). The last one
  opens on refresh or login, "Νέα συζήτηση" starts a new one, and there is a list with delete.
- The server is the source of truth for history. The browser sends `conversation_id` and the new message only.
- An action log: who, what, which params, outcome, when. The assistant can answer "τι έκανα χθες μέσω του βοηθού;".
- A second round after confirm: a short streamed Greek message (what happened, the entity, the next step, or why it
  failed). Cancellation is recorded too. The second round cannot run a write.
- CLI brain: half the time to first token on follow-up messages.

## Non-goals

- No change to which tools a role may use or to the confirm card contract (`params: [{label, value}]`, `expires_at`).
- Admins never read other users' conversations.
- No fixes to the open cosmetic items from the phase 7 addendum (card colours, card title).

## Anti-goals

- Any path where text from the browser reaches the model as an assistant turn or as a tool result.
- A card that runs days later, or runs twice.
- A JWT in argv, in a log, or on disk longer than needed.

## Decisions (owner, 2026-11-26)

- **Storage: option A.** Tables in the ErgoHub Postgres (Flyway) and endpoints under `/api/assistant/...` in Spring.
  The backend enforces ownership from the JWT, and the assistant stays stateless.
- Card TTL **15 minutes**, configurable (`app.assistant.action-ttl=PT15M`).
- Conversations kept **90 days** after the last message and removed by a scheduled job.
- The admin sees everyone's action log through a backend endpoint only (`GET /api/assistant/actions?all=true`).
  The MCP tool returns the caller's own actions only.
- Conversation list: a "Συζητήσεις" button in the panel header. It replaces the message list for a while (back
  arrow, "+ Νέα", rows with title, relative date and delete).

## Approaches considered (storage)

| | A: Spring + Postgres (chosen) | B: separate schema read by the assistant |
|---|---|---|
| Ownership | backend, from the JWT, like every other entity | the assistant re-implements it |
| Migrations | Flyway, already in the pipeline | a second migration tool in Python |
| Docker/k8s | one shared secret, the assistant stays stateless | DB credentials in the assistant |
| MCP history tool | reads a backend endpoint like every other tool | would need a new API on the assistant |
| Tests | Java ITs (H2) plus Python fakes | Python only |

## Design calls (Claude; the owner can correct them)

1. **Writes need an internal key.** With the user's JWT alone, a browser could write fake assistant messages into
   its own conversation. Endpoints that write messages or actions therefore require both the JWT and
   `X-Assistant-Key` (shared secret `ASSISTANT_INTERNAL_KEY`, constant-time compare). If the key is missing in the
   config, those endpoints return 403. The browser can only list, read and delete.
2. **`EXECUTING` state.** Claim moves `PENDING -> EXECUTING` in one conditional UPDATE. The result moves
   `EXECUTING -> CONFIRMED|FAILED`. If an action stays in `EXECUTING` longer than 5 minutes, the job marks it
   `FAILED` with "Άγνωστο αποτέλεσμα: η εκτέλεση διακόπηκε." and never retries it.
3. **Not owner:** a conversation returns 404 (no enumeration). A claim returns 403, as the owner asked.
4. **Confirm outcome on the API path.** The write `tool_use` already received its "awaiting confirmation"
   `tool_result` in the turn that proposed it. The Messages API allows only one result per `tool_use_id`, so the
   outcome enters the history as a separate `ACTION_RESULT` item. It is rendered to the model as a user-role message
   whose body is wrapped in `<action_result>…</action_result>` (data, not instructions). The CLI path gets the same
   text as a transcript or stream-json line.
5. **The second round is a normal chat turn with `after_action`.** The frontend calls `/assistant/chat` with
   `{conversation_id, after_action}` after `/assistant/confirm` returns. The server streams only when the action is
   the caller's, belongs to that conversation, is `CONFIRMED` or `FAILED`, and is the last item of the conversation
   (idempotent). In this round no write tools are offered (API path), and `CliTurn(followup=True)` drops write calls
   without a card. Cancellation writes an `ACTION_RESULT` item but starts no second round.
6. **JSON as `text`.** The ITs run on H2 with `ddl-auto=create-drop`, so params, display, tools and entities are
   JSON strings in `text` columns. Claim uses a JPQL conditional `UPDATE` (portable) instead of `RETURNING`.
7. **Action log retention 365 days** (`app.assistant.action-retention=P365D`), separate from conversations. When a
   conversation is deleted, its actions survive (`conversation_id` set to null).
8. **Date in the system prompt.** It carries today's date (Europe/Athens), so "χθες" resolves.
9. **CLI: one live process per (user, conversation).** It runs with `--input-format stream-json` and the same
   security flags.
   - The process is restarted when the JWT fingerprint changes, after 10 minutes idle, after a turn timeout, or when
     the client disconnects mid-turn.
   - At most 8 processes (LRU).
   - A cold start sends the server-side transcript once.
   - The `mcp.json` with the JWT is deleted as soon as the process reports the MCP server connected, if Task 0
     proves that the CLI does not re-read it. Otherwise it is kept in the 0700 dir only while the process lives.
   - All processes are killed on shutdown.
   - Rejected: `--resume` (needs session persistence on disk, which holds tool results and data) and a warm pool
     (a pooled process is bound to one JWT through `mcp.json`, so it cannot be shared between users).

## Measurements so far (CLI, sonnet, no tools, same flags as today)

| | process + MCP (`init`) | first token | full answer |
|---|---|---|---|
| new process per message (today), 3 runs | 0.38-0.39 s | 1.06-1.11 s | 2.16-2.34 s |
| live process, 1st message | 0.39-0.41 s | 1.19-1.24 s | 2.33-2.36 s |
| live process, 2nd and 3rd message | 0.01-0.03 s | 0.54-0.59 s | 1.19-1.32 s |

The live process halves the time to first token on follow-up messages without tools. Measurements with tools are
Task 0 of the plan: they need a client JWT, and the password given on 2026-11-26 was rejected with 401.

## Left to the builder

Class and component names inside the interfaces of the plan, Greek copy wording (with `greek-persona`, shown to the
owner before commit), and the exact LRU or idle bookkeeping.
