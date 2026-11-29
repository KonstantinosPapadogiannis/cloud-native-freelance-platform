# Sign-in Phase 5: Guidance and Final Check Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the sign-in roadmap: a public help page, consistent messages, nothing of one user left in the browser for the next, proven recovery, and the two deferred minors of phase 4.

**Architecture:** Small additive backend changes (registration rate limit, ticket cookie removal, redirect on a failed provider start, session policy endpoint, passkey name clean-up) and frontend changes around one place that forgets the previous user. No migration.

**Tech Stack:** Spring Boot 3.4, MockMvc ITs, React 19 + TypeScript, Vitest, Playwright (fake provider, CDP virtual authenticator).

**Spec:** docs/superpowers/specs/2026-11-29-auth-methods-design.md, sections 10, 11, 12.

## Global Constraints

- Registration and sign-in by password, provider and passkey behave as today. Any change to them needs the owner first.
- Owner decision of 2026-11-29: sign-up keeps its messages (`USERNAME_TAKEN`, `EMAIL_TAKEN`); it only gets a per-address rate limit. One-by-one probing stays possible and is recorded in the audit.
- Public forms (sign-in, password recovery, passkey) answer the same whether or not an account exists.
- Messages are the exact texts of design section 11, in `frontend/src/i18n`, one backend code per case.
- The help page describes only what is available.
- Branch `redesign`; no AI attribution; no push. `git status`, `git diff --cached`, `git log` before each commit; stage own files only.

## Review Focus

- Password registration then provider sign-up in one tab: the pending page must not sign in to the first account (Task 3).
- A second user takes over a tab after sign-out or expiry: no password, username or sign-up ticket of the first (Tasks 2, 3).
- Another tab signs in as someone else: this tab must not keep showing the previous user's screens (Task 3).
- A provider button pressed too often or after its keys were removed: a Greek message, not raw JSON (Task 4).
- A passkey name sent straight to the API with line breaks: stored and mailed on one line (Task 5).

---

### Task 1: Registration rate limit

**Files:**
- Create: `src/main/java/dit/hua/gr/backend/config/RegistrationConfig.java`
- Modify: the controllers of `POST /api/register` and `POST /api/oauth/register`, `application.properties`, `application-test.properties`, `docker/docker-compose.e2e-oauth.yml`, `frontend/src/i18n/el.ts`
- Test: `src/test/java/dit/hua/gr/backend/api/RegistrationLimitIT.java`

**Interfaces:**
- Produces: bean `registrationLimiter` (`RequestRateLimiter`, `app.registration.max-per-hour`, env `APP_REGISTRATION_MAX_PER_HOUR`, default 20, window 1 h), shared by both endpoints; 429 `TOO_MANY_REQUESTS`.

- [ ] Failing IT with `app.registration.max-per-hour=2`: two registrations from `10.1.1.1` pass or conflict as today, the third is 429 `TOO_MANY_REQUESTS` even for a taken email; `10.1.1.2` still passes; `/api/oauth/register` from `10.1.1.1` is 429 too.
- [ ] Run it, see it fail; implement; test profile and E2E overlay set 1000.
- [ ] `byCode.TOO_MANY_REQUESTS` no longer speaks of reset requests: «Έγιναν πολλές προσπάθειες σε λίγο χρόνο. Περίμενε λίγο και δοκίμασε ξανά.»
- [ ] Run the IT and the affected Vitest files; commit `feat(auth): limit sign-up attempts per address`.

### Task 2: Remove the sign-up ticket

**Files:**
- Modify: `OAuthController.java`; `SecurityConfig.java` only if CORS or matchers require it
- Test: `OAuthRegistrationIT.java`

**Interfaces:**
- Produces: `DELETE /api/oauth/session` → 204, clears `eh_oauth_ticket`, no authentication.

- [ ] Failing IT: response is 204 with `Set-Cookie` `eh_oauth_ticket=`; `Max-Age=0`; `Path=/api/oauth`; same answer without a cookie.
- [ ] Implement; run; commit with Task 3 if it has no use alone, else `feat(auth): let the browser drop its sign-up ticket`.

### Task 3: Nothing left for the next user

**Files:**
- Create: `frontend/src/lib/forgetUser.ts` (+ test)
- Modify: `lib/session.ts`, `lib/startSession.ts`, `lib/pendingLogin.ts`, `api/client.ts`, `api/sessionEnd.ts`, `pages/Login.jsx`, `pages/Register.jsx`, `hooks/useIdleSession.ts`
- Test: `frontend/e2e/flows/oauth.spec.ts`

**Interfaces:**
- Produces: `forgetUser(): void` removes `token`, `username`, idle deadline from localStorage and the pending credentials, and calls `dropSignUpTicket()` (`api/sessionEnd.ts`, `DELETE /api/oauth/session`, keepalive, never throws). Theme and assistant dismissal stay: they belong to the device. The idle reason in the sign-in address stays.

- [ ] Failing Vitest: `forgetUser` leaves only device keys; `logout()` and the default expiry handler leave no `username` and no pending credentials; password sign-in and registration drop the ticket; `pendingLoginFor(undefined)` returns null and clears; a `storage` event giving `token` another subject reloads the page, the same subject does not.
- [ ] Implement; run those Vitest files.
- [ ] E2E in `oauth.spec.ts` `aProviderSignUpAfterAPasswordSignUpInTheSameTab`: register with the form, then continue with the provider in the same page, finish the form; approve the **first** account; pending page stays for 12 s, `localStorage.token` is null, sessionStorage has no `ergohub.pendingLogin`. Then sign in and out with the first account: no `token`, `username` or pending credentials remain.
- [ ] Commit `fix(auth): leave nothing of one user for the next in a tab`.

### Task 4: Messages

**Files:**
- Modify: `OAuthController.java`, `frontend/src/lib/oauthMessages.ts`, `i18n/el.ts`
- Test: `OAuthSignInIT.java`, `oauthMessages.test.ts`, `errors.test.ts`

- [ ] Failing IT: a throttled `GET /api/oauth/github/start` is 302 to `/login?oauth_error=TOO_MANY_REQUESTS&provider=github` (replaces the JSON 429 expectation); a known provider without keys is 302 with `OAUTH_PROVIDER_ERROR`; an unknown name stays 404.
- [ ] Failing Vitest: `oauthMessage('TOO_MANY_REQUESTS','github')` equals `el.errors.byCode.TOO_MANY_REQUESTS`; `el.errors.byCode.ACCOUNT_PENDING === el.auth.notVerified`; one table test pinning every section 11 text.
- [ ] Implement; run; commit `fix(auth): explain every refused sign-in in the app`.

### Task 5: Passkey names on one line

**Files:** `dto/PasskeyNameRequest.java`, `dto/PasskeyRegistrationRequest.java`; test `PasskeyManagementIT.java`

- [ ] Failing IT: rename to `"Κινητό\r\nνέα γραμμή τέλος\t"` stores `"Κινητό νέα γραμμή τέλος"`; a name of only line breaks is 400.
- [ ] Runs of `\p{Cc}`, `\p{Zl}`, `\p{Zp}` become one space, then strip. Run; commit `fix(auth): keep passkey names on one line`.

### Task 6: Security page message in view

**Files:** `pages/account/AccountSecurity.tsx` (+ test), `e2e/flows/passkeys.spec.ts`

- [ ] Failing Vitest: after an action fails or succeeds, `scrollIntoView({block:'nearest'})` is called on the message wrapper (stub it on `Element.prototype`). E2E on both flow projects: after adding a passkey from the bottom panel, the status is `toBeInViewport()`.
- [ ] Wrapper with `scroll-mt-24`; implement; run; commit `fix(auth): bring the outcome on the security page into view`.

### Task 7: Help page

**Files:**
- Create: `frontend/src/pages/public/SignInHelp.tsx` (+ test), `frontend/src/lib/useSessionPolicy.ts`
- Modify: `SessionController.java` or `OAuthController.java` neighbour for the endpoint, `App.jsx`, `Login.jsx`, `Register.jsx`, `AccountSecurity.tsx`, `i18n/el.ts`, `e2e/support/routes.ts`
- Test: `SessionIT.java`

**Interfaces:**
- Produces: `GET /api/public/auth/session-policy` → `{"idleTimeoutMinutes": 30}`; route `/help/sign-in`; `el.help.signIn`.

Content: password; providers (only the configured ones, section omitted when none); passkeys (computer, phone, security key; note when the browser has no support); idle limit (sentence omitted if the policy cannot be read); recovery (forgotten password, no password yet, lost passkey device, unconfirmed email loses providers and passkeys); approval wait.

- [ ] Failing IT: anonymous GET returns the configured minutes.
- [ ] Failing Vitest: only configured providers are named; none configured → no provider section; the minutes come from the policy; links from login, register and security point to `/help/sign-in`.
- [ ] Load `greek-persona`, write the copy, implement; add the route to `publicRoutes`.
- [ ] Run; commit `feat(auth): add a public sign-in help page`.

### Task 8: Recovery end to end

**Files:** `e2e/flows/oauth.spec.ts`, `e2e/flows/passkeys.spec.ts`, `e2e/support/mailhog.ts` or `password-reset.spec.ts` helpers moved to `e2e/support/reset.ts`

- [ ] `aProviderAccountGetsItsFirstPasswordByEmail`: provider sign-up, approval, forgot form, mailed link, new password, password sign-in; security page shows the password set and the provider still linked.
- [ ] `aLostPasskeyDeviceIsRemovedAfterAnotherSignIn`: add a passkey, remove the virtual authenticator, sign in with the password, delete the passkey, the list is empty.
- [ ] Unknown address on the forgot form gives the same status text. Run both specs; commit `test(auth): cover account recovery end to end`.

### Task 9: Closing

- [ ] README (features, configuration, testing with the E2E overlay), `docs/USER_MANUAL.md`, `docs/manual/manual.html` + PDF build, `docs/audit/2026-11-audit.md` (including the accepted enumeration limit). Commit `docs(auth): document the sign-in methods`.
- [ ] `mvn verify`; `npx vitest run`; `npm run build`; Playwright flows, flows-mobile (with fake provider), a11y, a11y-mobile, responsive, including light and dark.
- [ ] `/security-review` of the new endpoints; fix findings with a test first.
- [ ] `pg_dump` into `../ergohub-backups`; rebuild backend and frontend on :3010 without the E2E overlay; restart frontend after the backend; admin and an existing user sign in.
- [ ] Tick the roadmap; commit `docs(auth): close phase 5 of the sign-in roadmap`.
