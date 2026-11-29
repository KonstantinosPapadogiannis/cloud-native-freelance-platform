# Passkeys (Sign-in Roadmap Phase 4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed-in user adds, renames and removes passkeys on «Ασφάλεια λογαριασμού» and signs in with one without typing a username.

**Architecture:** Spring Security's `Webauthn4JRelyingPartyOperations` does the WebAuthn verification behind our own endpoints; JPA adapters implement its two repository interfaces. Challenges are single-use database rows, so the chain stays stateless, and sign-in ends in the existing `AuthSessionService.start(user, PASSKEY)`. The frontend converts the options and the credential between base64url JSON and the browser API.

**Tech Stack:** Spring Boot 3.4.1, Java 21, Spring Security 6.4.2 WebAuthn, `com.webauthn4j:webauthn4j-core:0.28.3.RELEASE`, Flyway, Testcontainers, React 19, Vitest, Playwright (Chromium virtual authenticator).

**Spec:** `docs/superpowers/specs/2026-11-29-auth-methods-design.md` (sections 4, 8, 9, 10, 11, 12)

## Global Constraints

- Sign-up and sign-in with password and with providers do not change. If a task needs that, stop and ask.
- Public endpoints answer the same whether or not any account exists.
- Migrations only add; `pg_dump` before the migration runs on :3010.
- `rpId` is the host of `app.base-url`; the allowed origin is its scheme, host and non-default port.
- Discoverable credential, user verification `required` for registration and sign-in.
- Challenges live 5 minutes and work once.
- Adding or removing a passkey needs a sign-in within `app.security.reauth-window` (10 minutes), else `403 REAUTH_REQUIRED`. Renaming does not.
- Administrators may add passkeys; providers stay refused for them.
- The last sign-in method is never removed (`409 LAST_SIGN_IN_METHOD`). Every add and removal sends an email.
- `ACCOUNT_PENDING` applies to passkey sign-in, after the signature is verified.
- No JWT or secret in URLs or logs. UI text in `frontend/src/i18n/el.ts`, one error code per case.
- Exact copy: «Η σύνδεση με passkey ακυρώθηκε.» and «Αυτό το passkey δεν αντιστοιχεί σε λογαριασμό. Συνδέσου με άλλον τρόπο.»
- Branch `redesign`; `git status` and `git log` before every commit; stage files by name; no AI attribution; no push.

## Review Focus

1. A double click on «Προσθήκη passkey» or on the sign-in button starts one ceremony.
2. A dismissed browser prompt shows the cancel message and leaves the button usable.
3. A passkey removed on the server but still on the device answers `PASSKEY_UNKNOWN`, never a 500.
4. A base URL with a non-default port, an explicit default port or a path gives the right origin and `rpId`.
5. A blank or over-long passkey name is refused with `VALIDATION_FAILED`.

---

### Task 1: Schema, entities and the credential store

**Files:**
- Modify: `pom.xml` (dependency `com.webauthn4j:webauthn4j-core:0.28.3.RELEASE`)
- Create: `src/main/resources/db/migration/V17__passkeys.sql`
- Create: `model/WebauthnUser.java`, `model/Passkey.java`, `repository/WebauthnUserRepository.java`, `repository/PasskeyRepository.java`
- Create: `passkey/JpaPasskeyStore.java`, `passkey/JpaPasskeyUsers.java`
- Test: `service/PasskeyMigrationPostgresIT.java`, `passkey/JpaPasskeyStoreIT.java`

(Java paths are under `src/{main,test}/java/dit/hua/gr/backend/`.)

**Interfaces:**
- Produces: table `webauthn_users(user_id PK → users ON DELETE CASCADE, handle UNIQUE)`; table `webauthn_credentials(id identity PK, user_id → users ON DELETE CASCADE, credential_id VARCHAR(1400) UNIQUE, public_key BYTEA, signature_count BIGINT, uv_initialized, transports, backup_eligible, backup_state, attestation_object BYTEA, attestation_client_data BYTEA, label VARCHAR(60), created_at, last_used_at)`; table `webauthn_challenges(id VARCHAR(64) PK, purpose VARCHAR(16) CHECK IN ('REGISTRATION','SIGN_IN'), challenge VARCHAR(128), user_id → users ON DELETE CASCADE NULL, session_id UUID NULL, token_version INTEGER NULL, expires_at)`. Byte identifiers are stored as base64url text.
- Produces: `PasskeyRepository`: `findByUserIdOrderByCreatedAt(Integer)`, `findByCredentialId(String)`, `findByIdAndUserId(Long, Integer)`, `countByUserId(Integer)`, `deleteByCredentialId(String)`. `Passkey.rename(String)`.
- Produces: `JpaPasskeyStore implements UserCredentialRepository`; `JpaPasskeyUsers implements PublicKeyCredentialUserEntityRepository` (stored by `user_id`; name and display name always the current username).

- [ ] **Step 1: Failing tests.** `PasskeyMigrationPostgresIT` (modelled on `OAuthMigrationPostgresIT`): migrate to "16", insert a user, migrate on; assert version "17", the user row unchanged, the three tables exist, deleting the user removes its passkey rows. `JpaPasskeyStoreIT extends ApiTestBase`: `savedRecordReadsBackWithEveryField`, `savingTheSameCredentialUpdatesCounterAndLastUse`, `userEntityFollowsARenamedUser`.
- [ ] **Step 2:** `mvn -q test -Dtest='PasskeyMigrationPostgresIT,JpaPasskeyStoreIT'` → compile failure.
- [ ] **Step 3:** Add dependency, migration (column conventions of V16), entities and adapters. `save` updates the row with the same credential id, else inserts, resolving `user_id` from the handle.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5: Commit** `feat(auth): add the passkey schema and credential store`

### Task 2: Add, list, rename and remove passkeys

**Files:**
- Create: `config/PasskeyConfig.java`, `passkey/RelyingParty.java`, `model/WebauthnChallenge.java`, `repository/WebauthnChallengeRepository.java`, `passkey/PasskeyChallenges.java`, `service/PasskeyService.java`, `controller/PasskeyController.java`, DTOs `dto/PasskeyRegistrationRequest.java`, `dto/PasskeyNameRequest.java`
- Modify: `exception/ErrorCode.java`, `service/AccountSecurityService.java`, `service/SecurityNotifier.java`, `service/EmailTemplates.java`
- Test: `support/SoftwareAuthenticator.java`, `support/PasskeyTestBase.java`, `passkey/RelyingPartyTest.java`, `api/PasskeyManagementIT.java`

**Interfaces:**
- Consumes: Task 1.
- Produces: `record RelyingParty(String id, String origin)` with `static from(String baseUrl)`.
- Produces: `PasskeyChallenges.issue(Purpose, Bytes challenge, Integer userId, UUID sid, Integer tokenVersion): String ticket` and `Optional<WebauthnChallenge> consume(String ticket, Purpose)` — own transaction, deletes the row even when the caller then fails, empty when unknown or expired. Ticket and row id use `PasswordResetTokens.generate()/hash()`. `issue` sweeps expired rows.
- Produces: error codes `PASSKEY_UNKNOWN`, `PASSKEY_FAILED`, `PASSKEY_REGISTRATION_FAILED`, `PASSKEY_ALREADY_REGISTERED`.
- Produces, under `/api/account/passkeys`: `POST /options` → `{ticket, publicKey}` (no-store); `POST` `{ticket, name, credential}` → 201 `PasskeyView{id, name, createdAt, lastUsedAt}`; `PUT /{id}` `{name}` → 204; `DELETE /{id}` → 204. Another user's id → 404 `NOT_FOUND`.
- Produces: `Overview(hasPassword, canLinkProviders, recentSignIn, identities, List<PasskeyView> passkeys)`; `AccountSecurityService.requireRecentSignIn(UUID sid)` and `boolean isLastMethod(User)` (`password == null && identities + passkeys <= 1`), used by `unlink` and passkey removal.
- Produces: `SecurityNotifier.passkeyAdded(User, String name)`, `passkeyRemoved(User, String name)`.
- Produces: `SoftwareAuthenticator(String origin, String rpId)`: `String create(JsonNode publicKey)` and `String get(JsonNode publicKey)` return credential JSON (ES256, attestation `none`, CBOR via jackson-dataformat-cbor); setters for `userVerified`, `counter`, `userHandle`.

- [ ] **Step 1: Failing tests.** `RelyingPartyTest`: `http://localhost:3010` → (`localhost`, same); `https://ergohub.example:443/app` → (`ergohub.example`, `https://ergohub.example`). `PasskeyManagementIT`:
  - options carry `rp.id=localhost`, `residentKey=required`, `userVerification=required`, and the user's earlier credentials in `excludeCredentials`
  - add → 201, listed in `GET /api/account/security`, one security email; an ADMIN can add
  - stale sign-in → 403 `REAUTH_REQUIRED` for options, add and delete; rename still 204
  - reused ticket, expired ticket (clock +6 min), another session's ticket, foreign origin, `userVerified=false` → 400 `PASSKEY_REGISTRATION_FAILED`, nothing saved
  - same credential twice → 409 `PASSKEY_ALREADY_REGISTERED`
  - name `"  "` and 61 characters → 400 `VALIDATION_FAILED`; stored name is trimmed
  - another user's passkey: rename and delete → 404
  - delete → gone, email sent, other PASSKEY sessions revoked, the asking session stays
  - passwordless user with one passkey → 409 `LAST_SIGN_IN_METHOD`; with a passkey and one provider, unlinking the provider is allowed
  - anonymous → 401
- [ ] **Step 2:** `mvn -q test -Dtest='RelyingPartyTest,PasskeyManagementIT'` → FAIL.
- [ ] **Step 3:** Implement. `PasskeyConfig` builds the operations bean with `setCustomizeCreationOptions` forcing `userVerification REQUIRED` and `residentKey REQUIRED`. Registration lives in `PasskeyService`: consume the ticket first (outside the saving transaction), then in one transaction lock the user, require same user, sid and token version, rebuild the options from the stored challenge, call `registerCredential`; map `RuntimeException` from verification to `PASSKEY_REGISTRATION_FAILED`. `credential` deserializes with `WebauthnJackson2Module` on a dedicated `ObjectMapper`.
- [ ] **Step 4:** Same command plus `-Dtest` for `AccountSecurityIT` → PASS.
- [ ] **Step 5: Commit** `feat(auth): let users add, rename and remove passkeys`

### Task 3: Sign in with a passkey; recovery drops passkeys

**Files:**
- Create: `controller/PasskeySignInController.java`, `service/PasskeySignInService.java`, `dto/PasskeySignInRequest.java`
- Modify: `config/PasskeyConfig.java` (limiter bean `passkeyLimiter`: 60 per 10 minutes), `service/PasswordResetService.java`
- Test: `api/PasskeySignInIT.java`, `api/PasswordlessRecoveryIT.java`

**Interfaces:**
- Consumes: `PasskeyChallenges`, `SoftwareAuthenticator`, `PasskeyRepository`.
- Produces: `POST /api/public/passkeys/options` → `{ticket, publicKey}` (no `allowCredentials`, `userVerification=required`); `POST /api/public/passkeys/session` `{ticket, credential}` → `AuthenticationResponse` (no-store). Already `permitAll`; `SecurityConfig` is untouched.

- [ ] **Step 1: Failing tests.** `PasskeySignInIT`:
  - success → token that opens `/api/account/security`, session method `PASSKEY`, `lastUsedAt` set; works with no username sent
  - options write no `webauthn_users` row
  - unknown credential and removed credential → 401 `PASSKEY_UNKNOWN`
  - reused ticket, expired ticket, registration ticket, foreign origin, `userVerified=false`, counter going backwards, another user's `userHandle`, missing `userHandle`, garbage credential JSON → 401 `PASSKEY_FAILED`, no session
  - unapproved user with a valid passkey → 403 `ACCOUNT_PENDING`
  - request 61 from one address → 429 `TOO_MANY_REQUESTS`
  - password login of the same user still works
  `PasswordlessRecoveryIT`: the first password of an unproven-email account removes its passkeys and mails; a proven email or an existing password keeps them.
- [ ] **Step 2:** `mvn -q test -Dtest='PasskeySignInIT,PasswordlessRecoveryIT'` → FAIL.
- [ ] **Step 3:** Implement: consume ticket; look the credential up by id (absent → `PASSKEY_UNKNOWN`); in one transaction lock the owner, read the credential again, require `userHandle` equal to the owner's handle, call `authenticate`, check `isVerified`, `sessions.start(user, SessionMethod.PASSKEY)`.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5: Commit** `feat(auth): sign in with a passkey`

### Task 4: Browser layer and the sign-in button

**Files:**
- Create: `frontend/src/lib/webauthn.ts`, `frontend/src/api/passkeys.ts`, `frontend/src/components/public/PasskeyButton.tsx`
- Modify: `frontend/src/pages/Login.jsx`, `frontend/src/i18n/el.ts` (`el.passkeys`), `frontend/src/i18n/errors.ts` or the mapping that holds codes
- Test: `frontend/src/lib/__tests__/webauthn.test.ts`, `frontend/src/components/public/__tests__/PasskeyButton.test.tsx`

**Interfaces:**
- Produces: `passkeysSupported(): boolean`; `createPasskey(publicKey): Promise<CredentialJson>`; `getPasskey(publicKey): Promise<CredentialJson>`; `passkeyMessage(error: unknown): string` (`NotAllowedError`/`AbortError` → cancelled, `InvalidStateError` → already on this device, API codes → their text, else the failed text).
- Produces: `api/passkeys.ts`: `signInOptions()`, `signIn(ticket, credential)`, `registrationOptions()`, `register(ticket, name, credential)`, `rename(id, name)`, `remove(id)`; type `PasskeyView`.
- Produces: `<PasskeyButton divider={boolean} />`, renders nothing when unsupported; on success `startSession` and navigate as the password form does.

- [ ] **Step 1: Failing tests.** Conversion round-trips base64url both ways (challenge, user id, excluded ids; credential response fields including `userHandle`). Button: hidden when unsupported; success stores the session and navigates to the role home; cancel shows «Η σύνδεση με passkey ακυρώθηκε.» and re-enables; `PASSKEY_UNKNOWN` shows its text; double click calls `signInOptions` once.
- [ ] **Step 2:** `npx vitest run src/lib/__tests__/webauthn.test.ts src/components/public/__tests__/PasskeyButton.test.tsx` → FAIL.
- [ ] **Step 3:** Implement; place the button after `ProviderButtons`, with the «ή» divider only when there are no providers. The password form's code does not change.
- [ ] **Step 4:** Same command plus the Login and ProviderButtons tests → PASS.
- [ ] **Step 5: Commit** `feat(auth): offer passkey sign-in on the login page`

### Task 5: Passkeys on the security page

**Files:**
- Create: `frontend/src/pages/account/Passkeys.tsx`
- Modify: `frontend/src/pages/account/AccountSecurity.tsx`, `frontend/src/api/oauth.ts` (`passkeys: PasskeyView[]`), `frontend/src/i18n/el.ts`, `frontend/e2e/support/longData.ts`
- Test: `frontend/src/pages/account/__tests__/AccountSecurity.test.tsx`

**Interfaces:**
- Consumes: Task 4.

- [ ] **Step 1: Failing tests:** lists name, added and last-used dates; adding asks for a name, calls options → browser → register once, reloads, reports success; blank name keeps the add button disabled; cancel shows the message; rename saves the trimmed name; removal confirms first and shows `el.oauth.lastMethod` on 409; stale sign-in offers to sign in again, also to an administrator with no passkey; an administrator can add a passkey; unsupported browser lists and removes but offers no add.
- [ ] **Step 2:** `npx vitest run src/pages/account` → FAIL.
- [ ] **Step 3:** Implement the panel with the page's `act()` guard; the sign-in-again panel shows whenever the sign-in is old.
- [ ] **Step 4:** Same command, then `npm run typecheck` and lint (script names from `package.json`) → PASS.
- [ ] **Step 5: Commit** `feat(auth): manage passkeys from the security page`

### Task 6: End to end, accessibility, close-out

**Files:**
- Create: `frontend/e2e/flows/passkeys.spec.ts`
- Modify: `frontend/playwright.config.ts` (`flows-mobile` includes `passkeys`), `frontend/e2e/a11y.spec.ts` if the new states are not covered by the routes, the roadmap, README sign-in section if one describes sign-in methods

- [ ] **Step 1:** Flow with CDP `WebAuthn.addVirtualAuthenticator` (ctap2, internal, resident key, user verified): a fresh approved account adds a passkey, renames it, logs out, signs in with it without typing, removes it, and the next attempt shows the unknown-passkey text. Password sign-in of the same account still works.
- [ ] **Step 2:** `mvn verify`, `npx vitest run`.
- [ ] **Step 3:** `pg_dump` of :3010, rebuild :3010, check `flyway_schema_history` shows 17.
- [ ] **Step 4:** Playwright `flows`, `flows-mobile`, a11y and responsive projects; check the login page and the security page with passkeys in light and dark.
- [ ] **Step 5:** Sign in as admin and as an existing user on :3010.
- [ ] **Step 6:** Tick Phase 4 in the roadmap, note the owner's manual device check as open. Commit `test(auth): cover passkeys end to end` and `docs(auth): close phase 4 of the sign-in roadmap`.
