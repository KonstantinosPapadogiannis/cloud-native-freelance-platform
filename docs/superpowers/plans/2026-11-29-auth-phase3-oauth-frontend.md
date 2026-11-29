# Auth Phase 3: Provider Sign-in in the Frontend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let people sign in, sign up and manage Google, GitHub and Microsoft sign-in from the UI, with the keys passed in by every deployment path.

**Architecture:** The Phase 2 backend owns the whole OAuth protocol; the frontend only links to `/api/oauth/{id}/start`, exchanges the HttpOnly ticket on `/oauth/complete` and calls the account endpoints. Providers are rendered from `GET /api/public/auth/providers`, so a deployment without keys looks exactly as before.

**Tech Stack:** React 19, react-router-dom 7, react-hook-form, axios (`api/client.ts`), Vitest, Playwright, Docker Compose, Kubernetes, Ansible.

**Spec:** `docs/superpowers/specs/2026-11-29-auth-methods-design.md` (sections 4, 7, 9, 11, 12)

## Global Constraints

- Password sign-up and sign-in behave as today. Any needed change: stop and ask. Approved (2026-11-29): the longer wrong-credentials text, shown only when at least one provider is configured.
- No key values in the repository and never printed. Variables: `OAUTH_{GOOGLE,GITHUB,MICROSOFT}_CLIENT_ID` / `_CLIENT_SECRET`, empty by default.
- UI text in `frontend/src/i18n/el.ts`, natural Greek; code, comments and commits in English.
- Query parameters are never echoed into the page; provider names come from a fixed slug map.
- Branch `redesign`, no AI attribution, no push; `git status` and `git log` before every commit; stage files by name.

## Review Focus

1. StrictMode runs the exchange effect twice and the ticket is one-use: exactly one `POST /api/oauth/session` (Task 3).
2. Unknown `oauth_error` or `provider` values in the URL: generic Greek message, nothing echoed (Tasks 1, 2).
3. Provider list request fails: sign-in and sign-up work as before, no buttons, no error (Task 2).
4. Double click on sign-up completion or on remove: one request (Tasks 3, 4).
5. Security overview fails to load: error with retry, no invented state (Task 4).

---

### Task 1: API client and messages

**Files:** Create `frontend/src/api/oauth.ts`, `frontend/src/lib/oauthMessages.ts`, `frontend/src/lib/__tests__/oauthMessages.test.ts`, `frontend/src/api/__tests__/oauth.test.ts`; modify `frontend/src/api/client.ts` (`/api/oauth` is public: no token), `frontend/src/i18n/el.ts` (new `oauth` section).

**Produces:**
- `type ProviderId = 'google'|'github'|'microsoft'`; `Provider {id, name}`; `OAuthSession = {status:'SIGNED_IN', token, role, isVerified} | {status:'REGISTRATION_REQUIRED', provider, email: string|null, emailLocked}`; `SecurityOverview {hasPassword, canLinkProviders, recentSignIn, identities: {provider, email, createdAt, lastUsedAt}[]}`
- `getProviders()`, `exchangeSession()`, `registerWithProvider({username, role, email})`, `getSecurity()`, `startLink(id): Promise<string>`, `unlink(id)`, `startUrl(id)`
- `providerName(slug: string|null|undefined): string|null`; `oauthMessage(code: string, provider?: string|null): string`

- [ ] Failing tests: spec texts exactly for `OAUTH_CANCELLED`, `OAUTH_PROVIDER_ERROR`, `OAUTH_EMAIL_IN_USE`, `LAST_SIGN_IN_METHOD`, `REAUTH_REQUIRED` with `{πάροχο}` = Google; every backend code has its own text; unknown code and unknown slug give the generic provider failure without echoing input; `/api/oauth/session` is sent without `Authorization`.
- [ ] Run `npx vitest run src/lib/__tests__/oauthMessages.test.ts src/api/__tests__/oauth.test.ts`: FAIL.
- [ ] Implement.
- [ ] Run again: PASS.
- [ ] Commit `feat(auth): add provider sign-in API client and messages`

### Task 2: Provider buttons on sign-in and sign-up

**Files:** Create `frontend/src/components/public/ProviderLogo.tsx` (inline official marks), `ProviderButtons.tsx`, `frontend/src/lib/useProviders.ts`, `components/public/__tests__/ProviderButtons.test.tsx`; modify `pages/Login.jsx`, `pages/Register.jsx`, `pages/__tests__/Login.test.jsx`.

**Produces:** `useProviders(): Provider[]` (empty while loading or on failure); `<ProviderButtons providers={Provider[]}/>` renders nothing for `[]`, otherwise a divider and one `<a href={startUrl(id)}>` «Συνέχεια με {name}» per provider; `<ProviderLogo id/>` (`aria-hidden`).

- [ ] Failing tests: one link per configured provider with the start href; nothing for an empty or failed list; `/login?oauth_error=OAUTH_CANCELLED&provider=github` shows «Η σύνδεση με GitHub ακυρώθηκε.»; hostile values are not echoed; 401 shows today's text without providers and the section 11 text with providers; `ACCOUNT_PENDING` via `oauth_error` shows `el.auth.notVerified`.
- [ ] Run those two test files: FAIL.
- [ ] Implement; the submit handlers stay untouched.
- [ ] Run: PASS (existing Login tests unchanged and green).
- [ ] Commit `feat(auth): offer configured providers on sign-in and sign-up`

### Task 3: `/oauth/complete`

**Files:** Create `frontend/src/lib/startSession.ts`, `frontend/src/pages/OAuthComplete.tsx`, `pages/__tests__/OAuthComplete.test.tsx`; modify `App.jsx`, `pages/Login.jsx` (uses `startSession`, same effects), `el.ts`.

**Produces:** `startSession(token: string, username: string, dispatch): string` (home path); route `/oauth/complete`.

- [ ] Failing tests: under `StrictMode` one exchange; `SIGNED_IN` stores token and username (JWT `sub`) and lands on the role home; `REGISTRATION_REQUIRED` shows username, role and email (read-only when `emailLocked`, editable and prefilled or empty otherwise); submit sends `{username, role, email}` once and goes to `/pending`; `USERNAME_TAKEN` / `EMAIL_TAKEN` keep the form with a message; `OAUTH_FLOW_EXPIRED`, `ACCOUNT_PENDING`, `OAUTH_NOT_ALLOWED`, `OAUTH_IDENTITY_IN_USE` show the message and a link to `/login`.
- [ ] Run: FAIL. Implement. Run with `Login.test.jsx`: PASS.
- [ ] Commit `feat(auth): complete provider sign-in and sign-up`

### Task 4: «Ασφάλεια λογαριασμού»

**Files:** Create `frontend/src/pages/account/AccountSecurity.tsx`, `AccountRoutes.tsx`, `pages/account/__tests__/AccountSecurity.test.tsx`, `frontend/src/layouts/roleNav.ts` (the three nav arrays moved out of the `*Routes.tsx` files, each ending with the security item); modify the three `*Routes.tsx`, `App.jsx` (`/account/*`, any signed-in role), `el.ts`.

**Interfaces:** Consumes Task 1 and 2. Produces `roleNav: Record<'ADMIN'|'CLIENT'|'FREELANCER', NavItem[]>`.

- [ ] Failing tests: password row says whether one exists and links to `/forgot-password`; linked identities show provider, email, dates; unlinked configured providers offer «Σύνδεση» which assigns `authorizationUrl` to the window; remove asks for confirmation, calls DELETE once, reloads; 409 shows the last-method text; `recentSignIn:false` and `REAUTH_REQUIRED` show the re-auth text with «Συνδέσου ξανά» that logs out to `/login`; `canLinkProviders:false` offers no linking; `?linked=google` and `?oauth_error=OAUTH_IDENTITY_IN_USE&provider=google` show messages; load failure shows retry.
- [ ] Run: FAIL. Implement. Run page and layout tests: PASS.
- [ ] Commit `feat(auth): add the account security page`

### Task 5: Deployment variables

**Files:** `docker/docker-compose.yml`, `kubernetes/backend-deployment.yml`, `kubernetes/backend-deployment-azure.yml` (`secretKeyRef`, `optional: true`), `kubernetes/secret.example.yml` (empty), `ansible/deploy-k8s-full.yml`, the docker, kubernetes, ansible and azure READMEs; outside the repo `../ergohub-local.yml` (`${VAR:-}` placeholders).

- [ ] Add the six variables to each path.
- [ ] Verify: `docker compose -f docker/docker-compose.yml config -q`; YAML parse of the edited manifests; `rg -c OAUTH_` shows every file; the diff holds no values.
- [ ] Commit `feat(deploy): pass provider sign-in keys to the backend`

### Task 6: End-to-end with a fake provider

**Files:** Create `frontend/e2e/support/fake-provider.mjs` (GitHub shape: `/authorize`, `/token` with PKCE check, `/user`, `/user/emails`, `POST /control` to set next user and outcome), `docker/docker-compose.e2e-oauth.yml` (service `fake-oauth` on :3999, backend `APP_OAUTH_GITHUB_*_URI` overrides, dummy client), `frontend/e2e/flows/oauth.spec.ts` (skips unless `E2E_FAKE_OAUTH=1`); modify `e2e/support/routes.ts`, `longData.ts`, `a11y.spec.ts`, `e2e/README` if present.

- [ ] Flows: sign-up through the provider → pending → admin approves → provider sign-in reaches the dashboard → security page lists the identity → removing it is refused as the last method; cancel returns to `/login` with the cancel text; existing email shows the in-use text; a password user links and removes the provider.
- [ ] Add `/account/security` to every role, `/oauth/complete` (sign-up form) and `/login`, `/register` with buttons to the intercepted a11y and responsive runs.
- [ ] Start the override on :3010, run the spec (flows, flows-mobile), then recreate the backend without the override.
- [ ] Commit `test(auth): cover provider sign-in end to end`

### Task 7: Close the phase

- [ ] `npm test`, `npm run typecheck`, `npm run lint`, `mvn verify`.
- [ ] `pg_dump`, rebuild frontend and backend on :3010 without the override.
- [ ] Playwright flows, a11y, responsive; admin and an existing user sign in on :3010.
- [ ] Tick the roadmap (real-provider check stays open: no keys), commit `docs(auth): close phase 3 of the sign-in roadmap`, hand over the Phase 4 prompt.
