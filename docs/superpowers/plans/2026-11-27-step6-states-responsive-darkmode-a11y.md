# Step 6: UI states, responsive to 375px, dark mode, accessibility. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (native, one task at a time, no subagents per CLAUDE.md). TDD per task with superpowers:test-driven-development. Steps use `- [ ]`.

**Goal:** Every page has correct loading, error and empty states, works at 375px, has a dark theme and meets WCAG 2.2 AA with keyboard-only use.

**Architecture:** Fix the shared pieces first (`StateBlock`, `ListState`, a new `Feedback` and `FieldError`), then apply them per page. Dark mode comes from semantic tokens in `styles/tokens.css`: first a refactor with no visual change, then the dark values. Accessibility and 375px are proven by Playwright checks in both themes.

**Tech Stack:** React 19, Vite 8, TypeScript, Tailwind v4 (no preflight), shadcn/radix-ui, framer-motion, Vitest, Playwright 1.65.

**Spec:** `design/PROMPT-redesign.md` ("Βήμα 2", item 6, and "Κάθε μήνυμα στη σελίδα σε άπταιστα ελληνικά"). Visual reference: `design/v2.html`, `design/v2-reference.png`.

## Global Constraints

- Branch `redesign`. Run `git branch --show-current` before each commit. No push, no AI attribution. Conventional Commits in English.
- Stage files by name. Never commit `.claude/`, `skills-lock.json`, `scripts/dev/seed_demo.py`, `frontend/tsconfig.tsbuildinfo`, `__pycache__`.
- All UI text in natural Greek in `frontend/src/i18n/el.ts`. Each error says what happened and what the user can do. Show the owner every new or changed string before the commit that adds it. Load `greek-persona` before writing them.
- No invented data. Keep every existing feature.
- Paths below are relative to `frontend/src` unless they start with `frontend/`.
- While working: `cd frontend && npx vitest run <file>`. Before each commit: `npx vitest run <touched dirs>` and `npm run build`. Full suite and `npm run lint` at the end of each part.
- `styles/__tests__/tokens.test.ts` and `app-base.test.ts` must pass. Change an asserted token value only where a task says so.

## Owner decisions (answered 2026-11-27; these override the recommendations and any task text that disagrees)

- **D1: orange stays exactly as in v2.** White on orange and orange text are not changed; they are documented AA contrast exceptions. No `--accent-text`, no change to `--on-accent`. The other contrast fixes in Task 8 (`--ink-3`, focus ring, `opacity-60`) still apply. The contrast test and the axe run list the orange pairs as the only allowed exceptions.
- **D2:** three-way toggle, default light (changed by the owner on 2026-11-27, was system).
- **D3:** the owner provides `E2E_ADMIN_USER` / `E2E_ADMIN_PASS` in the shell.
- **D4:** add `@axe-core/playwright`.

### Original questions

| # | Question | Recommendation | Blocks |
|---|----------|----------------|--------|
| D1 | White text on orange `#FF6B35` is 2.84:1 (AA needs 4.5). Change it to ink (6.59:1), or keep v2 and document the exception? | Ink text, orange unchanged. It departs from `v2-reference.png`. | Task 8 |
| D2 | Theme choice: follow the OS, a manual toggle, or both? | Three-way toggle (system, light, dark), default light (owner, 2026-11-27). | Task 10 |
| D3 | Credentials for authenticated 375px and axe checks: `E2E_ADMIN_USER` / `E2E_ADMIN_PASS` for the local stack. | Owner exports them in the shell; nothing is stored in the repo. | Tasks 11, 12 |
| D4 | Add `@axe-core/playwright` as a dev dependency? | Yes. | Task 12 |

## Audit: what exists and what is missing

| Page / component | Already there | Missing (task) |
|---|---|---|
| Shared `StateBlock`, `ListState` | loading, error with retry, empty | same error text for 403/404/500/network; empty has no hint or action; loading silent to screen readers (1) |
| Landing | states for hero cards and recent work; reduced motion | carousels have no pause button; white on orange; no `document.title` (5, 7, 8) |
| Talent, Jobs | all three states | Jobs keeps scroll position on page change; lime focus ring on Talent (7, 8) |
| FreelancerProfile | 404, error, loading, empty | lightbox: no focus trap, focus restore, scroll lock (7) |
| HowItWorks | static | contrast and 375px check only (8, 11) |
| Login | form | every failure reads "wrong credentials"; `?expired=1` ignored; browser-language validation; no title (3) |
| Register | Greek validation | errors not linked to fields, low contrast; no title (3) |
| PendingApproval, NotFound | complete | motion ignores reduced-motion; contrast (7, 8) |
| Admin Overview | skeleton, error | empty "projects by status" panel (1) |
| Admin Users, Projects | list states | success and error share one lime banner; email overflow; missing `aria-expanded` (2, 6, 11) |
| Admin Reports | list states | same banner; wrong label on status select (2, 6) |
| Client Overview | skeleton, error | no empty state with zero projects (1) |
| Client Projects | list states, form alerts | banner; fields not `aria-invalid`; smooth scroll ignores reduced motion (2, 6) |
| Client Applications | list states | banner; hardcoded "CV"; buttons lack item context (2, 6) |
| Client Profile | skeleton, error, notice | dark mode and 375px only |
| Freelancer Overview, Applications | complete | dark mode and 375px only |
| Freelancer FindProjects | list states, search | applications failure swallowed; plain "no matches"; form focus (4, 6) |
| Freelancer Work | list states | banner (2) |
| Freelancer Profile | states, notice | category load silent; portfolio delete has no busy state, failure not styled as error (2, 4) |
| Messenger | most chat states | thread shows "no messages" while loading or after failure; whole list is `aria-live`; no focus move on mobile (4, 7) |
| NotificationBell | popover | shows "empty" while loading or failed; no focus handling; may overflow at 375 (4, 7, 11) |
| Assistant | states, keyboard, focus return | lazy panel has no fallback or error boundary (5) |
| Layouts | skip links, labelled nav, mobile sheet | no focus/scroll on route change; floating launcher may cover content (5, 11) |
| App-wide | | no error boundary; no dark mode; unused legacy CSS (5, 9, 10) |

## Review Focus

1. API unreachable while a thread or the bell opens: error with retry, never an empty state (test in Task 4).
2. Expired token during a form submit: Login says the session expired (Task 3).
3. A lazy chunk fails to load after a redeploy: error screen with reload, not a blank page (Task 5).
4. Very long unbroken email, project title or message at 375px: no horizontal scroll (Task 11).
5. Theme storage blocked or holding a bad value: falls back to light, page renders (Task 10).

---

## Part A: states and messages

### Task 1: Error and empty states (1.5 h, low)

**Files:** Modify `components/public/StateBlock.tsx`, `components/app/ListState.tsx`, `i18n/el.ts`, `pages/client/Overview.tsx`, `pages/admin/Overview.tsx`, callers of `StateBlock kind="error"`. Test: `components/app/__tests__/ListState.test.tsx`.

**Interfaces:** Produces `StateBlock` props `error?: Error` (uses `ApiError.message` from `i18n/errors.ts`, else `el.states.errorText`) and `action?: ReactNode`; `ListState` props `emptyText?: string`, `emptyAction?: ReactNode`.

- [x] Tests: `shows the translated 403 message` (no generic text); `hides retry for 403 and 404`; `renders empty action`; `announces loading` (`role="status"` with `el.states.loading`).
- [x] Implement; pass `error` from every `useAsync` caller; add empty states to client overview (link to `/client/projects`) and admin status panel.
- [x] Verify tests and build. Commit `feat(ui): explain load errors and empty lists`.

**Risk:** a non-`ApiError` message in English must never reach the UI; test it.

### Task 2: Success and error feedback (1 h, low)

**Files:** Create `components/app/Feedback.tsx`. Modify `pages/admin/{Users,Projects,Reports}.tsx`, `pages/client/{Projects,Applications}.tsx`, `pages/freelancer/{Work,Profile}.tsx`. Test: `components/app/__tests__/Feedback.test.tsx`.

**Interfaces:** `type Message = { tone: 'success' | 'error'; text: string }`; `Feedback({ message }: { message: Message | null })`. Error: `role="alert"`, error colours, icon. Success: `role="status"`.

- [x] Tests: role per tone; `admin delete failure renders an alert`.
- [x] Replace each lime `<p role="status">` banner.
- [x] Verify. Commit `fix(ui): show failed actions as errors`.

### Task 3: Login, register, expired session (1.5 h, medium)

**Files:** Create `components/app/FieldError.tsx`. Modify `pages/Login.jsx`, `pages/Register.jsx`, `i18n/el.ts`, `i18n/errors.ts` (only if a login code is missing). Read first: `services/auth.jsx` (throws the response body, so the status is lost) and the backend login error codes. Tests: `pages/__tests__/Login.test.tsx`, `Register.test.tsx`.

**Interfaces:** `FieldError({ id, children })`; the field sets `aria-invalid` and `aria-describedby={id}`. `login()` rejects with `{ status?: number; code?: string; network: boolean }`.

- [x] Tests: 401 shows invalid credentials; 429, 500 and network show their own messages; pending account shows the approval message; `?expired=1` shows `el.errors.sessionExpired`; empty submit shows Greek field errors and focuses the first one.
- [x] Implement with `noValidate`; set both document titles.
- [x] Verify. Commit `fix(auth): report why sign-in failed`.

**Risk:** changing the thrown shape breaks existing auth tests and callers; grep `login(` first.

### Task 4: Stop swallowing load failures (2 h, medium)

**Files:** Modify `components/app/Messenger.tsx`, `components/app/NotificationBell.tsx`, `pages/freelancer/FindProjects.tsx`, `pages/freelancer/Profile.tsx`, `i18n/el.ts`. Tests: the two existing files in `components/app/__tests__/`.

- [x] Thread: `phase: 'loading' | 'ready' | 'error'` for the first page only. Tests: `does not show noMessages while loading`; `offers retry when history fails`; `keeps messages when a poll fails`; `load older failure says so`.
- [x] Bell: same three states; failed refresh keeps the last items.
- [x] FindProjects: if applications fail, warn and keep apply buttons usable (backend rejects duplicates); "no matches" uses `StateBlock`.
- [x] Freelancer profile: category error with retry; portfolio delete disables its button and reports through `Feedback`.
- [x] Verify. Commit one per component (`fix(chat): ...`, `fix(notifications): ...`, `fix(freelancer): ...`).

**Risk:** Messenger merge and read-receipt logic; do not change `mergePage`.

### Task 5: Error boundary and route changes (1.5 h, medium)

**Files:** Create `components/app/ErrorBoundary.tsx`, `components/app/RouteFocus.tsx`. Modify `App.jsx`, `components/assistant/AssistantLauncher.tsx`, `layouts/{PublicLayout,AppLayout}.tsx`, `pages/public/Landing.tsx`.

- [x] Tests: `a throwing child renders the error screen with reload`; `navigation scrolls to top and focuses main`; `query-only change does not move focus`.
- [x] `main#main` gets `tabIndex={-1}`; assistant panel gets its own boundary and a visible loading fallback; Landing title.
- [x] Verify. Commit `feat(ui): recover from render errors and focus new pages`.

## Part B: keyboard and screen readers

### Task 6: Forms and controls (2 h, low)

**Files:** `components/app/{ReasonForm,ImageField,ProjectTools}.tsx`, `pages/client/{Projects,Applications}.tsx`, `pages/freelancer/{FindProjects,Profile}.tsx`, `pages/admin/{Users,Projects,Reports}.tsx`, `i18n/el.ts`.

**Interfaces:** Consumes `FieldError`.

- [x] Tests: opening a reason or apply form focuses its first field, closing returns focus to the opener; invalid fields are `aria-invalid` and described; two `ReasonForm`s have distinct ids (`useId`); Reports select has its own label; file inputs are reachable once and show focus; approve/reject/CV buttons have accessible names with the item.
- [x] Implement; `scrollIntoView` uses `auto` under reduced motion.
- [x] Verify. Commit `fix(a11y): label forms and manage their focus`.

### Task 7: Dialogs, popovers, chat, motion (3 h, high)

**Files:** `pages/public/{FreelancerProfile,Landing,Jobs}.tsx`, `pages/{PendingApproval,NotFound}.tsx`, `components/public/{Dots,WorkCarousel,ReviewSlider}.tsx`, `hooks/useAutoplay.ts`, `components/app/{Messenger,NotificationBell}.tsx`.

- [x] Lightbox on radix `Dialog`: tests for Esc, arrows, focus trap, focus restore.
- [x] Bell: focus moves into the popover, Esc returns it to the button.
- [x] Chat: live region announces only new incoming messages (not older pages); scroll anchor moves out of the `<ul>`; mobile open focuses the thread heading, back focuses the conversation; typing dots `motion-reduce:animate-none`.
- [x] Carousels: pause/play button (WCAG 2.2.2); dots get a 24px hit area with the same visual size.
- [x] `MotionConfig reducedMotion="user"` once at app root; Jobs scrolls to results on page change.
- [x] Verify. Commit one per widget.

**Risk:** jsdom does not prove focus order; repeat by keyboard in Task 12.

## Part C: colour and themes

### Task 8: Contrast and focus ring (1.5 h, medium; needs D1)

**Files:** `styles/tokens.css`, `styles/app.css`, `components/ui/{button,badge}.tsx`, `components/app/StatusPill.tsx`, files using `text-brand`, `bg-brand text-white`, `ring-lime`. Test: `styles/__tests__/contrast.test.ts` (new), `tokens.test.ts`.

- [x] Test parses tokens and asserts every used text pair ≥ 4.5 and focus ring ≥ 3 against `bg` and `surface`.
- [x] `--ink-3: #6A645D`; orange pairs unchanged and listed as exceptions (D1); focus ring is solid ink on light surfaces, lime on night; remove `opacity-60` on text.
- [x] Screenshot landing next to `v2-reference.png`, show the owner. Commit `fix(a11y): meet AA contrast and visible focus`.

### Task 9: Semantic tokens, no visual change (2.5 h, medium)

**Files:** `styles/{tokens,app}.css`, `index.css`, `App.css`, delete `styles/auth.css`, every file with `bg-white`, `text-white`, `bg-ink`, `red-*`.

**Interfaces:** Produces tokens `--surface`, `--solid` / `--on-solid` (today ink on white), `--danger` / `--danger-bg`; night tokens stay fixed.

- [x] Take screenshots of public pages at 1600 and 375 before any edit.
- [x] Remove dead legacy CSS and the Poppins import; check `App.css` rules before deleting.
- [x] Replace hardcoded colours with tokens. White stays only on night or photos.
- [x] Verify: pixel comparison with the before screenshots; `rg 'bg-white|text-red-|bg-red-'` returns only night/photo cases. Commit `refactor(ui): use semantic colour tokens` (legacy removal in its own commit).

**Risk:** without preflight the legacy reset may be holding layout together; compare every public page.

### Task 10: Dark theme and toggle (2.5 h, medium; needs D2)

**Files:** Create `lib/theme.ts`, `components/app/ThemeToggle.tsx`, `frontend/public/theme.js`. Modify `styles/tokens.css`, `index.css`, `frontend/index.html`, both layouts, `i18n/el.ts`.

**Interfaces:** `type Theme = 'system' | 'light' | 'dark'`; `getTheme(): Theme`; `setTheme(t: Theme): void` (sets `data-theme` on `<html>`, `localStorage` key `ergohub.theme`).

- [x] Starting palette: bg `#1A1714`, surface `#25211D`, ink `#F3F0EA`, ink-2 `#C9C2B8`, ink-3 `#A39C92`; accent and lime unchanged; `--solid` flips with its text. Extend the contrast test to dark.
- [x] Tests: default follows the media query; stored value wins; bad or throwing storage gives `system`.
- [x] `theme.js` runs in `<head>` before paint (external file, safe under a CSP); update `theme-color`; Tailwind `dark` variant bound to `data-theme` so shadcn `dark:` classes agree; logos and payment badges stay legible.
- [x] Show the owner dark screenshots. Commit `feat(ui): add dark theme with a toggle`.

## Part D: proof

### Task 11: 375px on every page (2.5 h, medium; needs D3)

**Files:** Create `frontend/e2e/responsive.spec.ts`; modify `e2e/global-setup.ts`, `playwright.config.ts`, and the components that fail.

- [x] For every public route and every route of the three roles: `scrollWidth <= clientWidth` at 375; fixed launcher does not cover the last control; bell popover inside the viewport; chat composer visible.
- [x] Long-string case: route interception returns an 80-character unbroken email, title and message.
- [x] Fix failures (known suspects: admin users email, bell width, launcher, chat height). One screenshot per screen, both themes. Commit `fix(ui): fit every page at 375px`.

**Risk:** without D3 only public pages can be proven; say so, do not mark the task done.

### Task 12: Accessibility sweep (2 h, medium; needs D3, D4)

**Files:** Create `frontend/e2e/a11y.spec.ts`; modify `frontend/package.json`, lockfile, failing components.

- [x] axe with tags `wcag2a, wcag2aa, wcag21aa, wcag22aa` on every route, light and dark: zero violations (D1 exception listed explicitly if kept).
- [x] Keyboard pass per role: sign in, main task, chat, bell, assistant, lightbox, theme toggle; every stop visibly focused. Record results in this file.
- [x] Full `npx vitest run`, `npm run build`, `npm run lint`. Commit `test(a11y): check every route with axe`.

**Results (2026-11-27).** `npx playwright test --project=a11y --project=a11y-mobile` (1440 and 375 px): `e2e/a11y.spec.ts` and `e2e/keyboard.spec.ts`. Full run 246 passed, 60 skipped (real accounts), 2 failed on the desktop landing page; both passed after the fix. Vitest 476 passed, build ok, lint 0 errors (69 older warnings).

| Keyboard check (intercepted data) | Result |
|---|---|
| Every Tab stop on every route, light and dark, plus the chat thread: visible focus, not entirely hidden (WCAG 2.4.11) | pass |
| All roles: sign in, bell, assistant, theme toggle | pass |
| Admin approves a user, client posts a project, freelancer applies | pass |
| Client and freelancer open a conversation and send a message | pass |
| Visitor opens a portfolio work, moves through it and returns | pass |

Fixed: the message list could not be scrolled by keyboard; the bell popover and the assistant panel stayed open over the focused control after Tab; the floating assistant button hid focused controls.

Not covered: a screen reader.

**Real accounts (2026-11-27).** `--project=responsive --project=a11y --project=a11y-mobile` with a local admin: first run 328 passed, 66 skipped, 1 failed (keyboard walk started before the page painted). The 66 skips came from the global setup not sending the verification reason, so no client or freelancer account was created. After both fixes: real-account runs 90/90, mobile keyboard 66/66. The client and freelancer accounts are new, so their pages hold no data; populated layouts are covered by the intercepted-data runs.

## Estimate

| Part | Tasks | Hours | Difficulty |
|---|---|---|---|
| A states and messages | 1-5 | 7.5 | medium: Messenger and auth have existing behaviour to keep |
| B keyboard and readers | 6-7 | 5 | medium-high: focus handling and live regions |
| C colour and themes | 8-10 | 6.5 | medium: many files, visual regressions |
| D proof | 11-12 | 4.5 | medium: depends on credentials, unknown number of findings |
| **Total** | 12 | **23.5** | medium (±25%) |

Suggested sessions: one per part, `/compact` or a new session between them.

Step 7 (Playwright E2E per flow and role, visual comparison with `v2-reference.png`) is out of scope.
