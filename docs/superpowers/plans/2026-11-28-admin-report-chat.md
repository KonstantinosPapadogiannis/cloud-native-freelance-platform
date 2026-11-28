# Admin Chat Access Through Reports Implementation Plan

> **For agentic workers:** implement task by task (superpowers:executing-plans). Steps use checkboxes.

**Goal:** an admin can read, never write, the one conversation an open report is about.

**Architecture:** each report stores the conversation it concerns (`reports.chat_freelancer_id`), fixed when it is
filed. A new admin-only endpoint under `/api/report` serves it. `ChatThreads`, `/api/chat/**` and the chat socket
do not change, so the admin stays 403 there.

**Tech Stack:** Spring Boot, JPA, Flyway, H2 + Testcontainers PostgreSQL, React, Vitest, Playwright.

**Spec:** audit row 13.3 in `docs/audit/2026-11-audit.md`; `design/PROMPT-redesign.md` (admin report handling,
chat access by the permission table).

## Global Constraints
- Branch `redesign`; no push; no AI attribution; check `git status`/`log` before each commit.
- UI text in Greek (`el.ts`); code and commits in English. No invented data in the UI.

## Access rules

### Which conversation a report concerns (decided when it is filed)

| Reporter | `reportedUserId` | Conversation of the project with |
|---|---|---|
| Freelancer (assigned or applicant) | anything | the reporter, never another freelancer |
| Client | a freelancer | that freelancer |
| Client | none | the assignee at filing time |
| Client | none, nobody assigned | none |

The UI offers reporting only on IN_PROGRESS and COMPLETED projects and sends no `reportedUserId`, so from the UI
it is always the conversation with the assignee. A later assignment never changes a filed report.

### Who may read it

| Case | `GET /api/report/{id}/messages` |
|---|---|
| Admin, report PENDING or IN_REVIEW | 200, whole thread, including messages after the report |
| Admin, report RESOLVED or DISMISSED | 403 |
| Admin, report with no conversation | 404 |
| Admin, unknown report | 404 |
| Conversation with no messages | 200, empty, `X-Total-Count: 0` |
| Client or freelancer (reporter included) | 403 |
| Anonymous | 401 |

- Read only: no send, no read receipts, no socket events, no unread changes, no presence.
- Every successful read is logged: admin username, report id, page.
- The report form tells the reporter that admins can read the conversation while the report is open.
- No MCP tool: private messages stay out of the assistant's context, where the admin also has write tools.
  `ergohub-mcp` is not changed.
- Known limit: an admin can reopen a closed report and read again; the log is the only trace.

## Interfaces
- `V13__report_chat_freelancer.sql`: `reports.chat_freelancer_id` nullable, FK to users. Backfill: reporter if not
  the project's client, else `reported_user_id`, else `projects.freelancer_id`.
- `Report.getChatFreelancer(): User`, `@JsonIgnore` (the PUT response returns the entity).
- `ReportDTO.getConversationFreelancer(): String`; null when there is no conversation or the report is closed.
- `GET /api/report/{id}/messages?page=0&size=50` → `List<MessageDTO>` ascending, `X-Total-Count`; paging as
  `ChatService.getMessages` (page 0 newest, `MAX_PAGE_SIZE`).
- Frontend: `getReportMessages(reportId: number, page = 0): Promise<{ messages: ChatMessage[]; total: number }>`;
  `components/app/ReportChat.tsx`, `ReportChat({ report }: { report: Report })`.

## Review Focus
- Report closed while the transcript is open: it disappears on save; a stale "load older" shows the Greek 403 text.
- A reporter with threads on two projects: each report returns only its own project's thread.
- Admin reading leaves the participants' unread counters untouched.
- Long thread: older pages prepend without duplicates when new messages arrived in between.
- Message text renders as plain text (no HTML).

## Tasks

### 1. Pin the conversation (one commit)
- [x] Failing tests in `CvCompleteReportIT`: one per row of the first table, plus "assignment after filing leaves
      the report without a conversation"; `ReportChatMigrationPostgresIT` for the V13 backfill
- [x] Migration, entity field, `ReportService.create`
- [x] Targeted tests green; commit `feat(reports): record which conversation a report concerns`

### 2. Admin endpoint (one commit)
- [x] Failing tests in new `ReportChatApiIT`: every row of the second table, paging, unread count unchanged;
      `PermissionMatrixIT` rows for anon, client, freelancer
- [x] `ReportService.getMessages(Integer reportId, int page, int size)` with the log line, controller mapping,
      `ReportDTO.conversationFreelancer`; `ChatApiIT.adminCannotReadChat` stays as is
- [x] Targeted tests green; commit `feat(reports): let admins read the conversation of an open report`

### 3. Reports page (one commit)
- [x] Failing Vitest in `Admin.test.tsx`: button only when `conversationFreelancer` is set; opens the transcript
      with sender and time; empty, error and "load older" states; no input field
- [x] API function, `ReportChat.tsx`, button in `ReportCard`, strings in `el.ts`:
      «Προβολή συνομιλίας», «Απόκρυψη συνομιλίας», «Συνομιλία με {username}», «Μόνο για ανάγνωση.»,
      «Δεν έχουν ανταλλαγεί μηνύματα.»
- [x] Vitest, `tsc`, lint green; commit `feat(admin): show the reported conversation on the reports page`

### 4. Notice to the reporter (one commit)
- [ ] Failing Vitest in `Forms.test.tsx`: the report form shows «Όσο η αναφορά είναι ανοιχτή, οι διαχειριστές
      μπορούν να διαβάσουν τη συνομιλία σου για αυτό το project.»
- [ ] Add the text under the reason field; commit `feat(reports): say that admins can read the conversation`

### 5. E2E, verification, docs
- [ ] `lifecycle.spec`: participants chat, one reports, admin reads the messages, resolves, the button is gone;
      commit `test(e2e): cover admin chat access through a report`
- [ ] Full suite (`mvn verify`, Vitest, Playwright); rebuild :3010; one screenshot of the reports page
- [ ] Row 13.3 of the audit → ✓ with the proving tests; commit
      `docs(audit): mark admin chat access through reports as covered`
- [ ] Prompt for the next session
