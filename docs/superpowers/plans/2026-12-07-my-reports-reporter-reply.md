# «Οι αναφορές μου» and the reporter reply: implementation plan (rev. 2)

Status: **implemented locally on 2026-12-07 (nothing committed, nothing deployed).** Original status: plan only. Mockup approved in principle by the owner on 2026-12-07.
Not approved yet: any change on :3020, any reindex, any live run, any commit or push. :3010 is never measured or touched.
Blocker: `legal_review` stays pending.

> Provenance: the first plan and the mockup were not on disk when this revision was written (searched the repo,
> `../Freelance-rag`, `../ergohub-mcp`, `~/.claude/plans`, the scratchpad). This revision is rebuilt from the
> owner's approvals plus the current code. If an older plan file exists, reconcile it against this one before step 1.

## Approved decisions

1. «Οι αναφορές μου» is its own item in the main sidebar of CLIENT and FREELANCER.
2. `reporterReply` is the **only** admin text the reporter ever sees. `adminResponse` stays internal.
3. `reporterReply` is optional while the report is open (PENDING, IN_REVIEW). It is validated **only** on the way to RESOLVED or DISMISSED.
4. The MCP `update_report` closing a report without a reply gets a clean **422**.
5. No email carries the reply text. No new assistant or MCP tool.

## Time model (corrected)

Three separate columns, so a deadline is never proved with a value that moves.

| column | meaning | rule |
|---|---|---|
| `reporter_reply` | the text the reporter sees | nullable, ≤ 2000 |
| `reporter_reply_at` | the moment the **first non-blank** reply was written | set once, **immutable**, never rewritten |
| `reporter_reply_updated_at` | the moment the text was last corrected | null until the first correction; moves on each later change |

Write rules (one place, `ReportService`):

- Incoming reply is trimmed. Blank or null keeps the stored one (same convention `adminResponse` has today).
- Stored reply is null and the incoming is non-blank: set `reporter_reply`, set `reporter_reply_at = now`, leave `updated_at` null.
- Stored reply exists and the incoming differs: set `reporter_reply` and `reporter_reply_updated_at = now`. `reporter_reply_at` is not touched.
- Incoming equals stored: no-op, no timestamp moves.
- A reply is never cleared once written (so `reply_at` can never point at nothing).

Enforcement, in three layers, because the whole point is evidence:

1. JPA: no setter other than `Report.applyReporterReply`, which sets `reporter_reply_at` once (`updatable=false` was rejected: it would block the first write).
2. Migration: `CHECK (reporter_reply IS NULL OR reporter_reply_at IS NOT NULL)` and a `BEFORE UPDATE` trigger that raises if `OLD.reporter_reply_at IS NOT NULL AND NEW.reporter_reply_at IS DISTINCT FROM OLD.reporter_reply_at`. The trigger is what makes it immutable against raw SQL and future code. **Needs owner approval** (it is the first trigger in the schema); fallback is layers 1 and 3 only.
3. Tests: an IT that edits the reply twice and asserts `reply_at` is byte-identical while `updated_at` moves; a raw-SQL attempt to change `reply_at` fails (if the trigger is approved).

Time source: the same one `createdAt` uses (`LocalDateTime.now()`, formatted by `IsoTime`), so the three timestamps are comparable.

Backfill: none. Existing closed reports keep a null reply. `admin_response` is **not** copied into `reporter_reply` (it is internal text and would leak). The page shows the status only for those, with a neutral line, no invented text.

## Validation rule

In `ReportService.updateReportStatus`, after applying the incoming reply: if the target status is RESOLVED or DISMISSED and the resulting `reporter_reply` is blank, throw `ApiException(422 UNPROCESSABLE_ENTITY, REPLY_REQUIRED, …)`. Nothing is saved (single transaction; the entity is not mutated before the check). Open statuses never validate it. Done in the service, not with `@NotBlank`, because Bean Validation would answer 400 and the rule depends on the target status.
Consequence to accept: re-saving a *legacy* closed report with no reply asks for one. That is intended.

## Diff plan

Backend (`src/main/java/dit/hua/gr/backend/`)

| file | change |
|---|---|
| `db/migration/V33__report_reporter_reply.sql` (new; V32 is the latest) | three columns, CHECK, trigger (if approved), no backfill |
| `model/Report.java` | `reporterReply`, `reporterReplyAt` (`updatable=false`), `reporterReplyUpdatedAt`, getters, one `applyReporterReply(String, LocalDateTime)` method that holds the write rules; no raw setters |
| `exception/ErrorCode.java` | add `REPLY_REQUIRED` |
| `dto/ReportUpdateRequest.java` | add `@Size(max = 2000) String reporterReply`; comment now says `adminResponse` is internal |
| `dto/ReportDTO.java` (admin view) | add `reporterReply`, `reporterReplyAt`, `reporterReplyUpdatedAt` |
| `dto/MyReportDTO.java` (new) | reporter view: id, projectId, projectTitle, status, createdAt, `reason`, `reporterReply`, `reporterReplyAt`, `reporterReplyUpdatedAt`. **No** `adminResponse`, `reportedUser`, `conversationFreelancer`, `chatFreelancer`. Separate class so a leak is impossible by construction |
| `repository/ReportRepository.java` | `findByReporterOrderByCreatedAtDesc(User)` |
| `service/ReportService.java` | `updateReportStatus(id, status, adminResponse, reporterReply)` with the rules above; `listMine(User)`; `create` returns `MyReportDTO` (today it returns the admin DTO to the reporter; harmless now because `adminResponse` is null, wrong in principle) |
| `controller/ReportController.java` | `GET /api/report/mine` (`CLIENT`, `FREELANCER`); `PUT` passes `reporterReply`. Notification payload unchanged: it carries no reply text. Edits of an already-sent reply do not re-notify (see open question 2) |

No change to mail templates or `NotificationService`: no reply text goes by email.

MCP (`../ergohub-mcp/src/ergohub_mcp/`)

| file | change |
|---|---|
| `server.py` `update_report` | add optional `reporter_reply` (default none, sent as `reporterReply` only when given); **fix the wrong description** on `admin_response`: it is internal, not shown to the reporter; docstring says so. A 422 reaches the existing `ErgoHubError → ToolError` path; assert the message is the backend's detail, no stack trace |
| `views.py` `report` | add the three reply fields to the admin read view |
| `README.md` | tool table line |

No new tool. The assistant side (`assistant/`) is untouched.

Frontend (`frontend/src/`)

| file | change |
|---|---|
| `api/appTypes.ts`, `api/app.ts` | `MyReport` type, `getMyReports()`, `Report` gets the three fields, `updateReport` takes `reporterReply` |
| `layouts/roleNav.tsx` | one `FlagIcon` item for CLIENT and one for FREELANCER, placed after messages |
| `pages/client/MyReports.tsx`, `pages/freelancer/MyReports.tsx` (thin wrappers over one shared component) + route registration | list, status chip, reply block, "first answered" date, "corrected" date only when `updatedAt` exists; real empty / loading / error states; data only from `/api/report/mine` |
| `pages/admin/Reports.tsx` | separate fields: «Απάντηση προς τον αναφέροντα» (visible to the reporter, required to close) and «Εσωτερική σημείωση» (admin only, never shown). Close button shows the 422 message inline |
| `i18n/el.ts` | nav label, page copy, field labels, error text, natural Greek |
| `lib/notificationRoute.ts` | `REPORT_STATUS_CHANGED` for CLIENT/FREELANCER now points at the new page instead of `/client/projects` and `/freelancer/work` |

Tests (run only the touched classes)

- `ReportServiceTest`: first reply sets `reply_at`; second edit moves only `updated_at`; identical edit moves nothing; blank keeps; close without reply → 422 and nothing persisted; close with a stored reply and blank request passes; open statuses never validate.
- New `ReportMineIT`: reporter A sees only their reports; no `adminResponse` key in the JSON; another user cannot see them; admin role is refused on `/mine`; a raw-SQL change of `reply_at` fails (if trigger approved).
- `ReportController` IT: PUT close without reply → 422 with `code=REPLY_REQUIRED`.
- MCP: `update_report` closing without a reply returns a `ToolError` carrying the 422 detail; with a reply it sends `reporterReply`.
- Frontend: Vitest for the shared page (empty, error, reply with and without correction date) and the admin form (inline 422); one Playwright pass per screen on :3020 **only after** the owner approves touching :3020.

## Order of work (each step its own Conventional Commit, none made without approval)

1. Migration + entity + `ErrorCode` + service rules + tests (red, then green).
2. DTOs, repository, controller, `/mine`, ITs.
3. MCP change + tests.
4. Frontend types, nav, page, admin form, i18n, tests.
5. Full suite once, then stop for review.

## Open questions for the owner

1. Approve the `BEFORE UPDATE` trigger that makes `reporter_reply_at` immutable at database level? Recommended yes.
2. A correction to an already-sent reply: notify the reporter again? Recommended no (the page shows the «διορθώθηκε» date); today every PUT notifies, so this is a small behavior change.
3. May an admin correct a reply after the report is closed? Assumed yes (that is what `updated_at` is for).

## Checklist

- [x] Time model corrected (immutable first-reply timestamp, separate update timestamp)
- [ ] Owner approves the revised diff plan
- [x] Steps 1 to 5 implemented locally, uncommitted. Awaiting review and a separate GO for commit, deploy, reindex and live checks.
