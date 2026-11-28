# Candidate Chat Implementation Plan

> **For agentic workers:** implement task by task (superpowers:executing-plans). Steps use checkboxes.

**Goal:** the client can chat with an applicant before hiring them, one conversation per (project, freelancer).

**Architecture:** `chat_messages.freelancer_id` identifies the conversation (no conversation table). One service,
`ChatThreads`, decides who may read or send; REST, WebSocket frames and the inbox all go through it.

**Tech Stack:** Spring Boot, JPA, Flyway, H2 + Testcontainers PostgreSQL, React, Vitest, Playwright, ergohub-mcp (Python).

**Spec:** the approved plan in the session prompt; `design/PROMPT-redesign.md` «Chat επαγγελματικού επιπέδου»;
audit row 13.3.

## Global Constraints
- Branch `redesign`; no push; no AI attribution; check `git status`/`log` before each commit.
- UI text in Greek (`el.ts`); code and commits in English. No invented data in the UI.

## Rules (decided by `ChatThreads`)

| Case | Read | Send |
|---|---|---|
| Assigned freelancer's thread, IN_PROGRESS | client, assignee | both |
| Assigned freelancer's thread, other state | client, assignee | 409 |
| WAITING application, project APPROVED | client; freelancer after the first message | client; freelancer after the first message (before: 409) |
| REJECTED application | client; freelancer only if messages exist | 409; freelancer without messages: 403 |
| WAITING application, other state | as above | 409 |
| No application, other candidate, admin, outsider | 403 | 403 |

A freelancer without messages has no conversation: read, read-mark and the single endpoint answer 403.
Client without `?freelancer` and no assignee: history empty, send 409, read-mark 0, single endpoint 404.

## Interfaces
- `ChatThreads.find(Integer projectId, String freelancer, User caller): Optional<ChatThread>`; empty = 403.
- `ChatThread(Project project, User freelancer, boolean readable, ChatBlock block)`; `block == null` = may send.
- `ChatBlock { AWAITING_CLIENT, APPLICATION_REJECTED, PROJECT_CLOSED, NOT_ASSIGNED }`
- REST: `?freelancer=` on `messages`, `send`, `read`; new `GET /api/chat/{projectId}/conversation`.
- `ConversationDTO` adds `freelancerUsername`, `canSend`, `sendBlock`. `ApplicationDTO` adds `projectStatus`.
- WebSocket events and frames carry `projectId` + `freelancer`. `NEW_MESSAGE` params add `freelancer`.

## Review Focus
- Notifications stored before this change have no `freelancer` param: reading any thread of the project clears them.
- A thread rejected or closed while open: the failed send refreshes it into read-only with the right reason.
- Presence: the first message of a new thread announces both sides without a reconnect.
- A frame without `freelancer` (old tab) falls back to the default thread.
- The same candidate on two projects keeps two separate threads.

## Tasks

### 1. Backend (one commit)
- [x] Check the local database for unmappable messages (8 audit rows; owner chose: delete inside V12)
- [x] Failing tests: `ChatApiIT`, `ChatSocketIT`, `PermissionMatrixIT` (rows for every ✗), deletion of a
      project/candidate with messages → 409, `ChatMigrationPostgresIT` (V1..V12 backfill)
- [x] `V12__chat_thread_freelancer.sql`: add column, backfill from `projects.freelancer_id`, delete the rest,
      NOT NULL, FK, index `(project_id, freelancer_id, timestamp, id)`
- [x] Entity, repository queries per thread, `ChatThreads`, `ChatService`, controllers, `ChatRealtime`,
      socket handler, `NotificationService`, DTOs
- [x] Targeted tests green; commit `feat(chat): let the client message applicants before hiring`

### 2. Frontend (one commit)
- [x] Failing tests: Messenger (key per thread, read-only reasons, single-conversation load), Applications
      buttons (client and freelancer), ProjectTools, notification link
- [x] `appTypes.ts`, `app.ts`, `Messenger.tsx`, both `Applications.tsx`, `ProjectTools.tsx`,
      `notificationRoute.ts`, `el.ts` (`ProjectTools` renders only after assignment, so its link needed no change)
- [x] `npm test` for touched files, typecheck; commit `feat(chat): open applicant conversations from the applications pages`

### 3. ergohub-mcp (own repo, one commit)
- [x] Optional `freelancer` on the chat tools, with tests (plus the card label in `assistant/`)

### 4. Verification and handoff
- [x] `lifecycle.spec.ts`: message → reply → hire; commit
- [x] Full suites (backend, frontend, mcp), rebuild :3010, Playwright flows
- [x] Audit row 13.3 updated; commit
