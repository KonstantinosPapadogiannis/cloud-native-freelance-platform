# Auth Phase 2: OAuth Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task, in this session, without subagents. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Users sign in and sign up with Google, GitHub or Microsoft next to the unchanged password login, and manage linked providers.

**Architecture:** Hand-written Authorization Code flow with PKCE inside Spring Boot, stateless like the rest of the API. Temporary state lives in two database tables, bound to the browser by `HttpOnly` cookies. Protocol classes live in the new package `oauth`; business rules in `service`. Every successful sign-in goes through `AuthSessionService.start`.

**Tech Stack:** Spring Boot 3.4.1, Java 21, JJWT 0.12.6 (id_token and JWKS), Spring `RestClient`, Flyway, H2 tests, Testcontainers PostgreSQL. No new dependency.

**Spec:** [2026-11-29-auth-methods-design.md](../specs/2026-11-29-auth-methods-design.md), sections 4, 7, 9, 10, 11, 12.

## Global Constraints

- `POST /api/login` and `POST /api/register` keep their request bodies, responses, status codes and error codes.
- V16 only adds tables and columns or relaxes constraints. No row is changed or deleted. Check the highest migration number again before creating the file.
- No automatic account linking by email. A user is recognised only by (`provider`, `subject`): Google `sub`, GitHub numeric `id`, Microsoft `tid:oid`.
- `ACCOUNT_PENDING` applies to every sign-in method. Admins can never sign in with, add or remove an external provider.
- Client ids and secrets come only from `OAUTH_<PROVIDER>_CLIENT_ID` / `_CLIENT_SECRET`. A provider without both is not listed and its endpoints answer 404.
- Redirect URI is `app.base-url` + `/api/oauth/{provider}/callback`.
- State request: 10 minutes, single use. One-time ticket: 1 minute, single use. Sign-up form ticket: 15 minutes. Recent sign-in window: 10 minutes (`app.security.reauth-window=PT10M`).
- No JWT, code verifier, provider token, client secret or ticket in a URL, a log or a response that does not need it. Exceptions from provider calls are logged by class name only.
- Comments, code and commits in English; user-facing email text in Greek. Commits: Conventional Commits, no AI attribution, stage only own files after `git status` and `git log`.
- Frontend work is Phase 3. Nothing under `frontend/` changes here.

## Review Focus

1. A pending link or sign-in started before a password reset, logout or admin email change must not complete afterwards (Tasks 5, 7, 8).
2. Two tabs or a double click on callback, exchange or sign-up: the second attempt gets `OAUTH_FLOW_EXPIRED`, never a second account or session (Tasks 5, 6).
3. A typo in the sign-up form (taken username) must not force a new round trip to the provider (Task 6).
4. A linked user later promoted to admin must not get in through the provider (Task 5).
5. Provider answers that are incomplete: no email, unverified email, GitHub 200 with an `error` body, rotated signing key (Tasks 3, 4).

## File Map

| File | Responsibility |
|---|---|
| `resources/db/migration/V16__external_identities.sql` | Schema |
| `model/ExternalIdentity`, `model/OAuthRequest`, `model/OAuthTicket` | Entities |
| `repository/ExternalIdentityRepository`, `OAuthRequestRepository`, `OAuthTicketRepository` | Queries |
| `oauth/OAuthProvider` (enum), `oauth/OAuthProviders` | Provider metadata and configuration |
| `oauth/IdTokenVerifier` | JWKS and id_token validation |
| `oauth/OAuthClient`, `oauth/ProviderIdentity`, `oauth/OAuthProviderException` | Token exchange and identity |
| `oauth/OAuthCookies` | The two cookies |
| `service/OAuthFlowService` | State: create and consume |
| `service/OAuthSignInService` | Callback outcome, ticket exchange, sign-up |
| `service/AccountSecurityService`, `service/SecurityNotifier` | Linking, removal, notices |
| `controller/OAuthController`, `controller/AccountSecurityController` | Endpoints |
| test `support/FakeOAuthProvider`, `support/OAuthTestBase` | Fake provider with generated RSA keys |

## API Contract (consumed by Phase 3)

| Endpoint | Access | Answer |
|---|---|---|
| `GET /api/public/auth/providers` | anyone | `[{"id":"google","name":"Google"}]` |
| `GET /api/oauth/{provider}/start` | anyone | 302 to the provider, sets `eh_oauth_flow` |
| `GET /api/oauth/{provider}/callback` | anyone | 302 to the frontend (below) |
| `POST /api/oauth/session` | ticket cookie | `{"status":"SIGNED_IN","token","role","isVerified"}` or `{"status":"REGISTRATION_REQUIRED","provider","email","emailLocked"}` |
| `POST /api/oauth/register` `{username, role, email?}` | ticket cookie | 201 `RegisterResponse` |
| `GET /api/account/security` | signed in | `{"hasPassword","canLinkProviders","recentSignIn","identities":[{"provider","email","createdAt","lastUsedAt"}]}` |
| `POST /api/account/identities/{provider}` | signed in | `{"authorizationUrl"}`, sets `eh_oauth_flow` |
| `DELETE /api/account/identities/{provider}` | signed in | 204 |

Callback redirects: `/oauth/complete` (ticket set); `/login?oauth_error=CODE&provider=slug`; for linking `/account/security?linked=slug` or `?oauth_error=CODE&provider=slug`.

New error codes: `OAUTH_CANCELLED`, `OAUTH_PROVIDER_ERROR`, `OAUTH_FLOW_EXPIRED` (400), `OAUTH_EMAIL_IN_USE`, `OAUTH_IDENTITY_IN_USE`, `OAUTH_PROVIDER_ALREADY_LINKED`, `LAST_SIGN_IN_METHOD` (409), `OAUTH_NOT_ALLOWED`, `REAUTH_REQUIRED` (403).

---

### Task 1: Schema V16, entities, optional password

**Files:** Create `V16__external_identities.sql`, the three entities and repositories. Modify `model/User` (password nullable, `emailVerified`), `model/MailType` (+`SECURITY_NOTIFICATION`), `repository/UserRepository`, `service/AuthenticationService`, `service/UserService`. Test: `service/OAuthMigrationPostgresIT`, `api/PasswordlessAccountIT`.

**Interfaces — Produces:**
- Schema: `users.password` nullable; `users.email_verified BOOLEAN NOT NULL DEFAULT FALSE`.
- `external_identities(id BIGSERIAL PK, user_id INTEGER NOT NULL FK users ON DELETE CASCADE, provider VARCHAR(16) NOT NULL CHECK GOOGLE|GITHUB|MICROSOFT, subject VARCHAR(255) NOT NULL, email VARCHAR(255), created_at TIMESTAMPTZ NOT NULL, last_used_at TIMESTAMPTZ, UNIQUE(provider, subject), UNIQUE(user_id, provider))`.
- `oauth_requests(state_hash CHAR(64) PK, browser_hash CHAR(64) NOT NULL, provider, code_verifier VARCHAR(128) NOT NULL, nonce VARCHAR(64) NOT NULL, user_id FK cascade NULL, session_id UUID NULL, token_version INTEGER NULL, expires_at NOT NULL)`; `user_id` null means sign-in, set means linking.
- `oauth_tickets(code_hash CHAR(64) PK, kind VARCHAR(16) CHECK SIGN_IN|SIGN_UP|SIGN_UP_FORM, provider, subject, user_id FK cascade NULL, token_version INTEGER NULL, email VARCHAR(255), email_verified BOOLEAN NOT NULL, expires_at NOT NULL)`.
- `mails_mail_type_check` dropped (`IF EXISTS`) and recreated with `SECURITY_NOTIFICATION`.
- `UserRepository.lockById(Integer): Optional<User>` (pessimistic write).
- `ExternalIdentityRepository`: `findByProviderAndSubject(SessionMethod, String)`, `findByUserIdOrderByCreatedAt(Integer)`, `findByUserIdAndProvider(Integer, SessionMethod)`, `countByUserId(Integer)`.
- `OAuthRequestRepository.lockByStateHash(String)`, `OAuthTicketRepository.lockByCodeHash(String)` (pessimistic write); both `deleteByExpiresAtBefore(Instant)`.
- Entities store `provider` as `SessionMethod`; `user_id` is a plain `Integer` column.
- `User.isEmailVerified()/setEmailVerified(boolean)`.

- [ ] **Step 1: Failing tests.** `OAuthMigrationPostgresIT.accountsFromVersion15SurviveAndPasswordlessRowsBecomePossible` (pattern of `SessionMigrationPostgresIT`: migrate to `"15"`, insert admin, client, pending freelancer; start the app): account columns unchanged, `email_verified` false for all, admin and client log in with 200, pending 403 `ACCOUNT_PENDING`; inserting a user with `password` NULL, a `mails` row of type `SECURITY_NOTIFICATION` and an `external_identities` row succeeds; a duplicate (`provider`,`subject`) fails; deleting the user removes its identities. `PasswordlessAccountIT.passwordLoginFailsLikeAWrongPassword`: user with null password → 401 `UNAUTHENTICATED`, detail `Invalid username or password`. `adminEmailChangeResetsEmailVerified`: PUT `/api/user/{id}` with a new email → false; with the same email in other case → stays true.
- [ ] **Step 2:** `./mvnw test -Dtest='OAuthMigrationPostgresIT,PasswordlessAccountIT'` → FAIL.
- [ ] **Step 3: Implement.** `authenticate` filters `u.getPassword() != null` before `matches`. `UserService.updateUser(Integer, AdminUserRequest)` sets `emailVerified=false` when the email differs ignoring case.
- [ ] **Step 4:** same command → PASS.
- [ ] **Step 5:** Commit `feat(auth): add the schema for external identities`.

### Task 2: Provider configuration and public list

**Files:** Create `oauth/OAuthProvider`, `oauth/OAuthProviders`, `controller/OAuthController`. Modify `application.properties`, `application-test.properties`. Test: `api/OAuthProvidersIT`.

**Interfaces — Produces:**
- `enum OAuthProvider { GOOGLE, GITHUB, MICROSOFT }` with `slug()`, `displayName()`, `sessionMethod()`, `static Optional<OAuthProvider> fromSlug(String)`, `static OAuthProvider of(SessionMethod)`.
- `record OAuthProviders.Config(OAuthProvider provider, String clientId, String clientSecret, String authorizationUri, String tokenUri, String jwksUri, String issuer, String apiUri, String scope)`.
- `OAuthProviders.configured(): List<Config>` (enum order), `require(String slug): Config` (404 `NOT_FOUND` otherwise).
- Properties `app.oauth.<slug>.{client-id,client-secret,authorization-uri,token-uri,jwks-uri,issuer,api-uri}`; only ids and secrets appear in `application.properties` as `${OAUTH_<P>_CLIENT_ID:}`; endpoint defaults live in the enum; the test profile blanks ids and secrets.
- Defaults: Google `https://accounts.google.com/o/oauth2/v2/auth`, `https://oauth2.googleapis.com/token`, `https://www.googleapis.com/oauth2/v3/certs`, issuer `https://accounts.google.com`, scope `openid email profile`. GitHub `https://github.com/login/oauth/authorize`, `https://github.com/login/oauth/access_token`, api `https://api.github.com`, scope `read:user user:email`. Microsoft `https://login.microsoftonline.com/common/oauth2/v2.0/authorize`, `.../common/oauth2/v2.0/token`, `https://login.microsoftonline.com/common/discovery/v2.0/keys`, issuer `https://login.microsoftonline.com/{tenantid}/v2.0`, scope `openid email profile`.

- [ ] **Step 1: Failing tests.** `noKeysMeansNoProviders` → `[]`. Nested context with `app.oauth.github.client-id/secret` set and Google with an id only → `[{"id":"github","name":"GitHub"}]`.
- [ ] **Step 2:** `./mvnw test -Dtest='OAuthProvidersIT*'` → FAIL.
- [ ] **Step 3: Implement.** `OAuthController` serves `/api/public/auth/providers` with `record ProviderView(String id, String name)`.
- [ ] **Step 4:** PASS. - [ ] **Step 5:** Commit `feat(auth): list the configured sign-in providers`.

### Task 3: id_token verification

**Files:** Create `oauth/IdTokenVerifier`, `oauth/OAuthProviderException`, test `support/FakeOAuthProvider`, test `oauth/IdTokenVerifierTest`.

**Interfaces — Produces:**
- `Claims IdTokenVerifier.verify(Config config, String idToken, String nonce)`, throws `OAuthProviderException extends RuntimeException` (message without token data). Constructor `(RestClient http, Clock clock)`.
- `FakeOAuthProvider implements AutoCloseable`: JDK `HttpServer` on a random port with `/token`, `/jwks`, `/user`, `/user/emails`; RSA keys via `Jwts.SIG.RS256.keyPair()`; `Config config(OAuthProvider)`; `String idToken(Consumer<JwtBuilder>)` with valid defaults; `rotateKey()`; `keyIssuer(String)` for the JWKS `issuer` member; `String authorize(String authorizationUrl, Account account)` returning a code bound to the URL's challenge, nonce and redirect URI; `/token` checks client id, secret, redirect URI, code single use and S256 verifier. `record Account(Map<String,Object> idTokenClaims, Map<String,Object> user, List<Map<String,Object>> emails, boolean tokenError)`.

**Rules:** header `alg` must be `RS256`; key by `kid`, cached 1 hour, refetched once when `kid` is unknown; `exp` required, 60 s skew, injected clock; `aud` contains client id, and `azp` equals it when `aud` has several values; `azp` present and different → reject; `nonce` equal; `sub` non-blank. Google accepts `iss` with or without `https://`, only when the configured issuer is Google's default form. Microsoft: `tid` must be a UUID; `iss` equals the configured issuer with `{tenantid}`→`tid`; the JWKS key must carry `issuer`, which after the same replacement equals `iss`.

- [ ] **Step 1: Failing tests** (each a method): accepts valid token; rejects wrong issuer, wrong audience, foreign `azp`, expired, missing `exp`, wrong nonce, signature by an unlisted key, HS256 token signed with the client secret, unsigned token; picks up a rotated key; Microsoft accepts a tenant token with template key issuer and one with a tenant-specific key issuer; rejects `iss` for another tenant than `tid`, non-UUID `tid`, key whose issuer is another tenant, key without issuer.
- [ ] **Step 2:** `./mvnw test -Dtest=IdTokenVerifierTest` → FAIL.
- [ ] **Step 3: Implement** with `Jwts.parser().keyLocator(...)` and `Jwks.setParser()`.
- [ ] **Step 4:** PASS. - [ ] **Step 5:** Commit `feat(auth): verify provider id tokens against their JWKS`.

### Task 4: Code exchange and identity

**Files:** Create `oauth/OAuthClient`, `oauth/ProviderIdentity`, `config/OAuthConfig` (RestClient bean `oauthRestClient`, 5 s connect, 10 s read, `User-Agent: ErgoHub`). Test: `oauth/OAuthClientTest`.

**Interfaces — Produces:**
- `record ProviderIdentity(OAuthProvider provider, String subject, String email, boolean emailVerified)`.
- `ProviderIdentity OAuthClient.identify(Config, String code, String codeVerifier, String redirectUri, String nonce)`, throws `OAuthProviderException`.

**Rules:** form POST with `grant_type=authorization_code`, `code`, `redirect_uri`, `client_id`, `client_secret`, `code_verifier`, `Accept: application/json`. Google: `emailVerified` true only for claim `true` or `"true"`. Microsoft: subject `tid:oid`, both required, `emailVerified` always false. GitHub: `GET {api}/user` numeric `id`; `GET {api}/user/emails`, the entry with `primary` and `verified`, else no email. Emails trimmed; blank, longer than 255 or without `@` → null and unverified.

- [ ] **Step 1: Failing tests:** `googleIdentityWithVerifiedEmail`, `googleUnverifiedEmailStaysUnverified`, `microsoftSubjectIsTenantAndObjectAndEmailIsNeverVerified`, `microsoftWithoutOidFails`, `githubUsesThePrimaryVerifiedEmail`, `githubWithoutVerifiedPrimaryHasNoEmail`, `missingEmailIsNull`, `githubErrorBodyWith200Fails`, `wrongVerifierFails`.
- [ ] **Step 2:** `./mvnw test -Dtest=OAuthClientTest` → FAIL. - [ ] **Step 3: Implement.** - [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(auth): exchange provider codes with PKCE`.

### Task 5: Start, callback, sign-in

**Files:** Create `oauth/OAuthCookies`, `service/OAuthFlowService`, `service/OAuthSignInService`. Modify `controller/OAuthController`, `config/SecurityConfig` (`/api/oauth/**` permitAll), `config/OAuthConfig` (bean `oauthStartLimiter`: 30 per 10 minutes per address), `exception/ErrorCode`. Test: `support/OAuthTestBase`, `api/OAuthSignInIT`.

**Interfaces — Produces:**
- `OAuthCookies`: `eh_oauth_flow` (10 min) and `eh_oauth_ticket`, `HttpOnly`, `SameSite=Lax`, `Path=/api/oauth`, `Secure` when the base URL is https; `set(response, name, value, maxAge)`, `clear(response, name)`.
- `OAuthFlowService.begin(Config, LinkContext link /* nullable */): Start(String authorizationUrl, String browserSecret)`; `record LinkContext(int userId, UUID sessionId, int tokenVersion)`. URL parameters: `response_type=code`, `client_id`, `redirect_uri`, `scope`, `state`, `code_challenge`, `code_challenge_method=S256`; `nonce` for Google and Microsoft; `prompt=select_account` for Google and Microsoft.
- `OAuthFlowService.consume(OAuthProvider, String state, String browserSecret): Optional<OAuthRequest>` — deletes only when the browser hash matches; empty for unknown, foreign browser, other provider; expired rows are returned as empty after deletion, but `consume` reports their linking flag: return `record Consumed(OAuthRequest request, boolean expired)`.
- State, browser secret and ticket codes: `PasswordResetTokens.generate()`, stored with `PasswordResetTokens.hash`.
- `OAuthSignInService.complete(ProviderIdentity): Outcome` — sealed: `Ticket(String code)` or throws `ApiException` (`OAUTH_EMAIL_IN_USE`, `OAUTH_NOT_ALLOWED`).
- `OAuthSignInService.exchange(String ticketCode): Exchange(SessionResult body, String formTicket /* nullable */)`.

**Rules:** callback consumes state first; `error=access_denied` → `OAUTH_CANCELLED`, other error or missing code or `OAuthProviderException` → `OAUTH_PROVIDER_ERROR`; invalid state → `OAUTH_FLOW_EXPIRED`. The provider is called outside any database transaction. `exchange` locks the ticket row then the user row, requires same `token_version`, identity still linked to that user, non-admin; the ticket deletion commits even when the answer is 403. A `SIGN_UP` ticket becomes a `SIGN_UP_FORM` ticket with a new code; presenting the form ticket again returns the same body.

- [ ] **Step 1: Failing tests:** `startRedirectsWithPkceStateNonceAndBrowserCookie`; `startOfAnUnconfiguredProviderIs404`; `startIsRateLimitedPerAddress`; `knownIdentitySignsInWithASessionOfThatMethod` (parameterised over the three providers; JWT works on `/api/session`, `auth_sessions.method` matches, `lastUsedAt` set); `pendingUserGetsAccountPending`; `adminWithALinkedIdentityIsRefused`; `unknownIdentityWithExistingEmailIsNotLinked` (`OAUTH_EMAIL_IN_USE`, no identity row); `unknownIdentityWithFreeEmailAsksForRegistration` (and a second `/session` call returns the same body); `cancelledAtProvider`; `providerFailure`; `stateCannotBeReused`; `stateFromAnotherBrowserIsRefusedAndStaysUsable`; `expiredStateIsRefused`; `stateOfAnotherProviderIsRefused`; `ticketIsSingleUse`; `ticketExpiresAfterOneMinute`; `passwordResetCancelsAPendingTicket` (bump `tokenVersion` → 400); `callbackRedirectNeverCarriesATokenOrTicket`.
- [ ] **Step 2:** `./mvnw test -Dtest=OAuthSignInIT` → FAIL. - [ ] **Step 3: Implement.** - [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(auth): sign in with Google, GitHub and Microsoft`.

### Task 6: Sign-up completion

**Files:** Create `dto/OAuthRegisterRequest(@NotBlank @Size(min=3,max=50) String username, @NotNull Role role, @Email @Size(max=255) String email)`. Modify `service/OAuthSignInService`, `controller/OAuthController`. Test: `api/OAuthRegistrationIT`.

**Interfaces — Produces:** `RegisterResponse OAuthSignInService.register(String formTicket, OAuthRegisterRequest)`.

**Rules:** only a live `SIGN_UP_FORM` ticket, else `OAUTH_FLOW_EXPIRED`. Role CLIENT or FREELANCER. Locked email (verified by provider): the stored one is used, the request field ignored, `email_verified=true`. Otherwise the request email is required (`VALIDATION_FAILED`), `email_verified=false`. `USERNAME_TAKEN`, `EMAIL_TAKEN`, validation errors keep the ticket. Success: user with null password, unapproved, identity row, `USER_REGISTERED` to admins, ticket deleted, cookie cleared. Identity registered meanwhile → `OAUTH_IDENTITY_IN_USE`.

- [ ] **Step 1: Failing tests:** `verifiedEmailIsLockedAndMarkedVerified`; `microsoftEmailCanBeChangedAndStaysUnverified`; `missingProviderEmailMustBeTyped`; `takenUsernameKeepsTheTicket`; `takenEmailIsRefused`; `adminRoleIsRefused`; `newAccountAwaitsApprovalAndNotifiesAdmins`, then after approval the next provider sign-in works; `secondSubmitIsRefused`; `formTicketExpiresAfter15Minutes`; `sessionTicketCannotRegister`.
- [ ] **Step 2:** `./mvnw test -Dtest=OAuthRegistrationIT` → FAIL. - [ ] **Step 3: Implement.** - [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(auth): complete a provider sign-up with a role`.

### Task 7: Account security: overview, link, remove, notices

**Files:** Create `service/AccountSecurityService`, `service/SecurityNotifier`, `controller/AccountSecurityController`. Modify `service/EmailService`, `service/EmailTemplates`, `config/OAuthConfig` (single-thread executor `securityMailExecutor`), `controller/OAuthController` (linking callback), `service/AuthSessionService` (`boolean signedInWithin(UUID sid, Duration window)`), `application.properties`. Test: `api/AccountSecurityIT`.

**Interfaces — Produces:**
- `AccountSecurityService.overview(int userId, UUID sid)`, `beginLink(int userId, UUID sid, Config): OAuthFlowService.Start`, `completeLink(OAuthRequest, ProviderIdentity)`, `unlink(int userId, UUID sid, OAuthProvider)`.
- `SecurityNotifier.providerAdded(User, OAuthProvider)`, `providersRemoved(User, List<OAuthProvider>)`: send after commit, off the request thread, failures only logged.
- `EmailService.sendSecurityNotice(String to, EmailTemplates.Email)`, stored as `SECURITY_NOTIFICATION`.

**Rules:** add/remove require sign-in within the window (`REAUTH_REQUIRED`) and non-admin (`OAUTH_NOT_ALLOWED`). `completeLink` locks the user and requires: request not expired, session `ACTIVE`, same `token_version`, approved, non-admin (else `OAUTH_FLOW_EXPIRED` / `OAUTH_NOT_ALLOWED`); identity of another user → `OAUTH_IDENTITY_IN_USE`; other identity of the same provider → `OAUTH_PROVIDER_ALREADY_LINKED`; same identity again → success without a second email. Linking never changes the user's email or `email_verified`. `unlink` locks the user row; not linked → 404; null password and one identity → `LAST_SIGN_IN_METHOD`.

- [ ] **Step 1: Failing tests:** `overviewListsPasswordAndIdentities`; `linkAddsTheIdentityAndSendsAnEmail` (then sign-in with it works); `linkIgnoresADifferentProviderEmail`; `staleSignInNeedsReauthentication` (both verbs, clock +11 min with activity); `adminCannotLinkOrRemove`; `identityOfAnotherUserIsRefused`; `secondAccountOfTheSameProviderIsRefused`; `logoutCancelsAPendingLink`; `passwordResetCancelsAPendingLink`; `linkFromAnotherBrowserIsRefused`; `removeDeletesAndSendsAnEmail`; `lastMethodCannotBeRemoved`; `removingUnlinkedProviderIs404`; `accountEndpointsRequireAToken`; `concurrentRemovalKeepsOneMethod` (two threads on a passwordless user with two identities → one `LAST_SIGN_IN_METHOD`, one identity left).
- [ ] **Step 2:** `./mvnw test -Dtest=AccountSecurityIT` → FAIL. - [ ] **Step 3: Implement.** - [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(auth): link and remove providers with email notices`.

### Task 8: Recovery rule

**Files:** Modify `service/PasswordResetService` (add `ExternalIdentityRepository`, `SecurityNotifier`), `service/PasswordResetServiceTest`. Test: `api/PasswordlessRecoveryIT`.

**Rules:** the request answers as today for every email. On reset, lock the user row; if the password was null and `email_verified` is false, delete the identities and send one removal notice. Verified or password accounts keep them. `email_verified` is not changed.

- [ ] **Step 1: Failing tests:** `passwordlessAccountGetsAFirstPasswordAndSignsInWithIt`; `unverifiedPasswordlessAccountLosesItsProviders` (old provider identity can no longer sign into it: `OAUTH_EMAIL_IN_USE`); `verifiedPasswordlessAccountKeepsItsProviders`; `passwordAccountKeepsItsProviders`.
- [ ] **Step 2:** `./mvnw test -Dtest=PasswordlessRecoveryIT` → FAIL. - [ ] **Step 3: Implement.** - [ ] **Step 4:** PASS with `PasswordResetApiIT,PasswordResetServiceTest`.
- [ ] **Step 5:** Commit `feat(auth): drop unverified providers on a first password`.

### Task 9: Close the phase

- [ ] Backend README: package `oauth`, endpoint rows. Commit `docs(auth): describe the provider sign-in endpoints`.
- [ ] `./mvnw verify`, `npx vitest run` (frontend), Playwright flows (without the keyboard and a11y suites, which already passed).
- [ ] `pg_dump` of the :3010 database into `../ergohub-backups/`, rebuild and restart the stack, check V16 applied and the account rows unchanged.
- [ ] On :3010: admin sign-in, existing user sign-in, a new password registration; `/api/public/auth/providers` returns `[]`.
- [ ] Tick Phase 2 in the roadmap, commit `docs(auth): close phase 2 of the sign-in roadmap`, write the Phase 3 prompt.
