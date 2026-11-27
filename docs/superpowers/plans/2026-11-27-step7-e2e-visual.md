# Step 7: End-to-End Flows and Landing Visual Comparison Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prove every flow of every role in a real browser against the real local stack, and compare the landing page with `design/v2-reference.png`.

**Architecture:** A new Playwright project `flows` (and `flows-mobile` for the lifecycle) runs against `http://localhost:3010` with no route interception; accounts are created per run through the API with the owner's local admin. A separate `visual` project compares the landing with `design/v2.html` using test-only fixture data. The intercepted-data projects of step 6 stay as they are.

**Tech Stack:** Playwright, React 19 + Vite, Spring Boot, Docker Compose (project `ergohub`).

**Spec:** `design/PROMPT-redesign.md` (step 7 and the section «Κανόνες»); feature IDs in `docs/audit/2026-11-audit.md` section 2.

## Global Constraints

- Branch `redesign` only. One commit per task, Conventional Commits, no AI attribution, no push.
- No fabricated data in the UI. Fixtures live under `frontend/e2e/` and never reach the bundle or the database.
- UI text only in `frontend/src/i18n/el.ts`; new Greek strings are shown to the owner before commit. Specs take accessible names from `el`, never as literals.
- Admin credentials only through `E2E_ADMIN_USER` / `E2E_ADMIN_PASS` on the command line; never written to a tracked file. `frontend/e2e/.auth/` stays ignored.
- Real-stack data is named `e2e_<role>_<HHMMSS>` (users) and `E2E <HHMMSS> …` (projects).
- A flow spec that finds a product bug: write the bug down in this file, fix it with a unit or IT test in the same task, then continue.
- Rebuild before a real-stack run: `docker compose -p ergohub -f docker/docker-compose.yml -f ../ergohub-local.yml --env-file ../ergohub-local.env up -d --build backend frontend`.

## Decisions for the owner (before Task 1)

- **D1 CV upload (regression found while planning).** `main` let a freelancer attach a CV (PDF, DOCX, image) to an application. The redesign sends only the cover letter; the backend and the client's CV download still exist. Proposal: restore it (Task 1).
- **D2 Test data.** Proposal: run on the local `:3010` database and delete what the API allows at the end of each run. Users and projects with completed work stay. Alternative: a second empty compose stack (about 1.5 h more).
- **D3 Assistant.** Proposal: the widget opens and closes in every role; one real read-only question runs only with `E2E_ASSISTANT=1` (uses the local claude-cli).
- **D4 Visual comparison.** A pixel diff against the PNG is meaningless (placeholder people, photos and numbers). Proposal: fixtures with the mockup's text, computed-style assertions against `v2.html`, and a side-by-side image for the owner.

## Review Focus

- A CV with no extension or a disallowed type: Greek field error, HTTP 400, never a 500 (Task 1).
- A CV above the multipart limit: a message that says the file is too large (Task 1).
- Double click on a submit button (post, apply, accept, send): one record only (Task 4).
- A session whose user is revoked while a page is open: sent to login with a message, no blank page (Task 3).
- A deep link to another role's page, or to a project chat the user is not part of: redirected or told so, no data shown (Task 6).

---

### Task 1: Restore the CV attachment (needs D1) (2 h, medium)

**Files:**
- Modify: `src/main/java/dit/hua/gr/backend/controller/ApplicationController.java` (`submit`), `frontend/src/api/app.ts`, `frontend/src/pages/freelancer/FindProjects.tsx`, `frontend/src/i18n/el.ts`
- Test: `src/test/java/dit/hua/gr/backend/api/CvCompleteReportIT.java`, `frontend/src/pages/freelancer/__tests__/`

**Interfaces:**
- Produces: `applyToProject(projectId: number, coverLetter: string, cv?: File | null): Promise<void>` (multipart with parts `coverLetter`, `cv` when a file is given, JSON otherwise); `el.app.freelancer.cvLabel`, `.cvHint`, `.cvInvalid`.

- [x] **Step 1:** IT `applyRejectsCvWithoutAllowedExtension`: parts `cv` named `resume` and `resume.exe` each give 400 with code `VALIDATION_FAILED` and no application row; `resume.PDF` gives 201.
- [x] **Step 2:** `./mvnw test -Dtest=CvCompleteReportIT` → the new test fails (500 / 201).
- [x] **Step 3:** In `submit`, before upload, accept only `.pdf .docx .jpg .jpeg .png` (case-insensitive). Run again → pass. Also assert a 7 MB file gives a 4xx with a stable code; map `MaxUploadSizeExceededException` if it does not.
- [x] **Step 4:** Vitest: picking `a.exe` shows `cvInvalid` and sends nothing; picking `a.pdf` calls `applyToProject(id, text, file)`; no file keeps the two-argument JSON behaviour; an oversize error from the API is shown in Greek.
- [x] **Step 5:** Add the optional file field (`accept=".pdf,.docx,.jpg,.jpeg,.png"`, 5 MB client check) to the apply form. `npx vitest run src/pages/freelancer src/api` → pass.
- [x] **Step 6:** Show the owner the three strings; commit `fix(applications): restore the CV attachment`.

### Task 2: Real-stack harness (1.5 h, low)

**Files:**
- Create: `frontend/e2e/support/live.ts`, `frontend/e2e/flows/smoke.spec.ts`, `frontend/e2e/global-teardown.ts`
- Modify: `frontend/playwright.config.ts`, `frontend/e2e/global-setup.ts`
- Delete: `frontend/e2e/legacy.spec.ts`, `frontend/e2e/legacy.spec.ts-snapshots/` (the legacy UI no longer exists)

**Interfaces:**
- Produces, in `support/live.ts`:
  - `stamp: string` (HHMMSS, stored in `accounts.json` by global setup)
  - `account(role: 'admin'|'client'|'freelancer'): Account` (fails the test, does not skip, when missing)
  - `api(account): Promise<APIRequestContext>` (Bearer token from `/api/login`)
  - `signedIn(browser, account): Promise<Page>` (own context, token in `localStorage.token`)
  - `watch(page): () => void` (the returned function asserts no `pageerror` and no `/api/` 5xx)
- Config projects: `flows` (`testDir` match `flows/.*\.spec\.ts`, 1440x900, base `E2E_BASE_URL`), `flows-mobile` (375x812, `lifecycle.spec.ts` only).

- [x] **Step 1:** `smoke.spec.ts`: each of the three accounts signs in through the login form, lands on `/<role>/dashboard`, signs out with `el` logout and a reload stays signed out.
- [x] **Step 2:** Write the helpers and config; teardown deletes this run's projects and users through the API and ignores `USER_IN_USE`.
- [x] **Step 3:** `E2E_ADMIN_USER=… E2E_ADMIN_PASS=… npx playwright test --project=flows` → 3 passed.
- [x] **Step 4:** Commit `test(e2e): add a harness for flows on the real stack`.

### Task 3: Visitor and account flows (1.5 h, medium)

**Files:** Create `frontend/e2e/flows/public.spec.ts`, `frontend/e2e/flows/accounts.spec.ts`

- [x] `public.spec.ts`: landing search goes to `/talent?q=…`; a category chip filters talent; talent card opens `/freelancers/:username`; `/jobs` lists the approved project this spec creates and shows no client email; `/how-it-works` and an unknown path render; theme choice survives reload.
- [x] `accounts.spec.ts`: register CLIENT and FREELANCER → pending page; duplicate username shows the Greek 409 message; login before approval shows the pending message; admin approves in the UI with a reason → the user signs in and has the approval notification; admin revokes while the user's page is open → next action lands on `/login` with a message; admin deletes a fresh user and it leaves the list; wrong password message.
- [x] Product bug found in Task 2, fix first (with an IT): `DELETE /api/user/{id}` returns 409 `USER_IN_USE` for any user that was ever approved, because `notifications.user_id` references `users` without cascade and approval writes a notification. Delete the user's notifications with the user (check the other references too). Until then the teardown leaves this run's `e2e_*` users behind.
- [x] Run both files → pass. Commit `test(e2e): cover visitor and account flows`.
- [x] Product bug found here: a revoked account's open page got 403 `ACCOUNT_PENDING` and stayed; `client.ts` now ends the session (unit tests in `client.test.ts`, `Login.test.jsx`).

### Task 4: The project lifecycle across the three roles (3 h, high)

**Files:** Create `frontend/e2e/flows/lifecycle.spec.ts` (`test.describe.serial`, three pages open at once)

- [x] Client posts a project with an image → admin's bell rises without reload; admin denies a second project with a reason and the client sees the reason; admin approves the first.
- [x] Freelancer finds it, applies with a PDF (double click → exactly one application); client's bell rises; client downloads the CV (bytes start `%PDF`) and accepts; a second freelancer's application becomes rejected with a notification.
- [x] Chat: client sends, freelancer receives without reload, unread badge appears and clears, read mark shows on the sender; Enter sends once; `<img src=x onerror=…>` renders as text.
- [x] Notification click marks it read and navigates; «mark all read» zeroes the badge.
- [x] Freelancer completes; client reviews; freelancer reviews; the review shows on the public profile; client files a report; admin sets its status and response and the reporter is notified.
- [x] `--project=flows --project=flows-mobile lifecycle` → pass. Commit `test(e2e): walk a project through all three roles`.

Product bugs this flow found, each fixed with a test first:
- The client never saw why a project was denied (`2c9bf92`).
- A client's typing or read frame closed the chat socket (lazy freelancer reference) (`32cb7cb`).
- Deleting a project with messages or reports answered 500; it is now 409 and nothing is removed.
- Deleting a freelancer with an accepted application and completed work answered 500; it is now 409 `USER_IN_USE`.

### Task 5: Editing flows and dashboards (1.5 h, medium)

**Files:** Create `frontend/e2e/flows/manage.spec.ts`

- [x] Freelancer saves profile and avatar; adds, edits and deletes a portfolio work; the public profile reflects each change.
- [x] Client uploads and removes the avatar; edits a project; replaces and removes its image; deletes it after confirming.
- [x] Admin Users, Projects and Reports: search, filter and pager narrow the list; each dashboard stat card leads to its list and its number equals the API's.
- [x] Run → pass. Commit `test(e2e): cover profile, project and admin management`.

### Task 6: Permissions in the browser and the assistant (needs D3) (1 h, low)

**Files:** Create `frontend/e2e/flows/access.spec.ts`

- [x] Signed out: every role route goes to `/login`. Each role opening another role's route is redirected and no `/api/` call returns another user's data.
- [x] Outsider opens `/<role>/messages?project=<id>` of the lifecycle-style project: no message text, Greek explanation.
- [x] API as the wrong role: approve project, verify user, accept application, read chat → 403.
- [x] Assistant opens, shows role suggestions, closes; with `E2E_ASSISTANT=1`, one question about «my projects» answers with this run's project title and writes nothing.
- [x] Run → pass. Commit `test(e2e): check role boundaries and the assistant`.

### Task 7: Landing against v2 (needs D4) (2 h, medium)

**Files:** Create `frontend/e2e/visual.spec.ts`, `frontend/e2e/support/v2Fixtures.ts`; modify `playwright.config.ts` (project `visual`, 1600x1000, light, reduced motion, base `:5174`)

**Interfaces:** Produces `serveV2Data(page: Page): Promise<void>` intercepting the `/api/public/*` calls with the mockup's two freelancers, four works, four categories and rating 4.9 / 120.

- [x] Compare computed styles between `design/v2.html` and the landing for: body background and font; nav logo; `h1` (family, weight, size, line height, letter spacing) and its `em` (background, radius, rotation); lead; search pill and button; hero cards (width, radius, rotation, offsets ±8px); sticker; section `h2`; work card radius and image height; assistant launcher position.
- [x] Each mismatch is fixed in the component, or listed here with the reason it is intentional (accessibility colours, added sections).
- [x] `toHaveScreenshot('landing-v2.png', { fullPage: true })` as the regression baseline; also write `test-results/landing-side-by-side.png` and show it to the owner.
- [x] Run → pass. Commit `test(e2e): compare the landing with the v2 reference`.

Fixed: work card tags kept the list indent; search pill 64px instead of 60px; category chips 36px instead of 33px.

Kept on purpose:
- The highlighted word uses the animated accent gradient (`.hero-mark`) the owner asked for.
- The first hero card is stacked above the second, so its rate stays readable (the mockup covers it).
- The sticker counts reviews, not clients: that is what the number is.
- Additions: theme switch, slideshow arrows and pause, heading underline, assistant dismiss button, reviews section, footer.

### Task 8: Closing proof (1 h, low)

**Files:** Modify `docs/audit/2026-11-audit.md` (new section 13), this plan

- [ ] Full `npx vitest run`, `./mvnw verify`, `npm run build`, `npm run lint`, then every Playwright project (run in the background, about 25 min).
- [ ] Section 13: one row per audit ID and per feature, with the spec or IT that proves it now, or «not covered» with the reason.
- [ ] Commit `docs(audit): record the end-to-end results`.

## Estimate

13.5 hours (±30%), medium-high: Task 4 depends on real-time timing and the number of product bugs is unknown. Suggested sessions: Tasks 1-2, 3-4, 5-6, 7-8.
