# Φάση B2: επαναφορά κωδικού, πλάνο υλοποίησης

> **Για όποιον εκτελεί το πλάνο:** χρησιμοποίησε το superpowers:executing-plans. Τα βήματα έχουν checkbox (`- [ ]`). Δεν υλοποιείται τίποτα πριν την έγκριση του owner.

**Στόχος:** Ο χρήστης που ξέχασε τον κωδικό του ζητά σύνδεσμο με email, ορίζει νέο κωδικό, και κάθε παλιά συνεδρία του παύει να ισχύει.

**Αρχιτεκτονική:** Πίνακας `password_reset_tokens` με μόνο το SHA-256 hash του token. Η ακύρωση των συνεδριών γίνεται με ακέραιο `token_version` στον χρήστη, που μπαίνει ως claim `tv` στο JWT και ελέγχεται σε κάθε αίτημα από το `JwtAuthenticationFilter`. Το μήνυμα που αποθηκεύεται στον πίνακα `mail` δεν περιέχει ποτέ τον σύνδεσμο.

**Stack:** Spring Boot, Flyway, JPA, JJWT, JUnit με το `ApiTestBase`, React με Vitest, Playwright, MailHog.

**Πηγή:** [2026-11-28-audit-closure.md](2026-11-28-audit-closure.md), ενότητα B2. Στηρίζεται στη B1: `MailSettings.link(...)`, `EmailTemplates.passwordReset(username, resetUrl)` και `EmailService.sendPasswordResetEmail(to, username, resetToken)`, που σήμερα δεν καλούνται από πουθενά.

## Αποφάσεις

| Θέμα | Απόφαση |
|---|---|
| Μη εγκεκριμένοι λογαριασμοί | Η επαναφορά επιτρέπεται σε όλους (απόφαση owner, 28-11-2026). Ο κωδικός αλλάζει, αλλά η είσοδος μένει `ACCOUNT_PENDING` μέχρι την έγκριση. Το `isVerified` δεν πειράζεται ποτέ. |
| Token | 32 τυχαία bytes από `SecureRandom`, κωδικοποίηση base64url χωρίς padding. Στη βάση μπαίνει μόνο το SHA-256 σε hex. Μίας χρήσης, λήξη 30 λεπτά (όπως λέει ήδη το email). |
| Ίδια απάντηση | `POST /api/password/forgot` απαντά πάντα `202` με το ίδιο σώμα, είτε υπάρχει το email είτε όχι, είτε έχει ξεπεραστεί το όριο. Το email στέλνεται ασύγχρονα, ώστε ο χρόνος απόκρισης να μη φανερώνει αν υπάρχει λογαριασμός. |
| Όρια | Ανά λογαριασμός: το πολύ 3 αιτήματα την ώρα (μετρούνται από τον πίνακα των tokens, άρα ισχύουν σε όλα τα replicas). Ο επιπλέον σιωπηλά δεν στέλνει email. Ανά IP: το πολύ 10 αιτήματα την ώρα στη μνήμη, και πάνω από αυτό `429 TOO_MANY_REQUESTS`. |
| Ακύρωση συνεδριών | `users.token_version` (int, default 0). Η επιτυχής επαναφορά το αυξάνει κατά 1. Token χωρίς claim `tv` θεωρείται `0`, άρα τα υπάρχοντα tokens δεν σπάνε στο deploy. |
| Λάθος token | Άγνωστο, ληγμένο ή ήδη χρησιμοποιημένο δίνει το ίδιο `400 RESET_TOKEN_INVALID`. |
| Κωδικός | Ίδιοι κανόνες με την εγγραφή: 8 έως 100 χαρακτήρες. |

## Global Constraints

- Branch `redesign`, ένα commit ανά λογική αλλαγή, Conventional Commits στα αγγλικά, χωρίς AI attribution, χωρίς push.
- UI στα ελληνικά, κώδικας, σχόλια και commits στα αγγλικά.
- Το token ή ο σύνδεσμος δεν γράφεται σε βάση, σε log ή σε απόκριση API.
- Tests: τρέχει η κλάση που αγγίζεις. Πλήρης σουίτα (`mvn verify`, Vitest, Playwright) μία φορά στο τέλος.
- Καμία υπάρχουσα λειτουργία δεν αλλάζει συμπεριφορά, εκτός από την ανάγνωση του `tv` στο φίλτρο.

## Review Focus

Είσοδοι που το πλάνο δεν ζητά ρητά, αλλά θα τους συναντήσει ο χρήστης. Κάθε γραμμή έχει test στο task που αναφέρεται.

1. Το email γράφεται με άλλα κεφαλαία (`Ana@Example.COM`): πρέπει να βρίσκει τον λογαριασμό (Task 3).
2. Διπλό κλικ ή δύο καρτέλες με τον ίδιο σύνδεσμο: το δεύτερο αίτημα παίρνει `RESET_TOKEN_INVALID`, ο κωδικός δεν αλλάζει δεύτερη φορά (Task 4).
3. Ζητά ο χρήστης δεύτερο σύνδεσμο και χρησιμοποιεί τον πρώτο: ισχύει μόνο ο τελευταίος, ο παλιός ακυρώνεται (Task 3).
4. Νέος κωδικός ίδιος με τον παλιό ή εκτός ορίων (7 ή 101 χαρακτήρες): ο ίδιος έλεγχος με την εγγραφή, `400` και το token μένει ζωντανό για νέα προσπάθεια (Task 4).
5. Το token μένει στη γραμμή διευθύνσεων και στο ιστορικό του browser: μετά το φόρτωμα της σελίδας αφαιρείται από το URL (Task 5).

## Δομή αρχείων

| Αρχείο | Ευθύνη |
|---|---|
| `src/main/resources/db/migration/V14__password_reset.sql` (νέο) | Πίνακας tokens και στήλη `token_version` |
| `model/PasswordResetToken.java`, `repository/PasswordResetTokenRepository.java` (νέα) | Αποθήκευση hash και χρόνων |
| `service/PasswordResetTokens.java` (νέο) | Παραγωγή και hash του token, χωρίς κατάσταση |
| `service/PasswordResetService.java` (νέο) | Αίτημα και ολοκλήρωση επαναφοράς, όρια |
| `service/RequestRateLimiter.java` (νέο) | Παράθυρο ανά κλειδί (IP) στη μνήμη |
| `controller/PasswordResetController.java`, `dto/ForgotPasswordRequest.java`, `dto/ResetPasswordRequest.java` (νέα) | Endpoints `/api/password/*` |
| `service/EmailService.java`, `service/JwtService.java`, `filter/JwtAuthenticationFilter.java`, `config/SecurityConfig.java`, `exception/ErrorCode.java`, `model/User.java`, `repository/UserRepository.java` | Τροποποιήσεις |
| `frontend/src/pages/ForgotPassword.tsx`, `ResetPassword.tsx`, `api/password.ts` (νέα), `App.jsx`, `pages/Login.jsx`, `i18n/el.ts`, `i18n/errors.ts` | Οθόνες και κείμενα |
| `frontend/e2e/flows/password-reset.spec.ts`, `frontend/e2e/support/mailhog.ts` (νέα) | E2E μέσω MailHog |

---

### Task 1: Σχήμα και παραγωγή token

**Files:**
- Create: `V14__password_reset.sql`, `model/PasswordResetToken.java`, `repository/PasswordResetTokenRepository.java`, `service/PasswordResetTokens.java`
- Modify: `model/User.java`, `repository/UserRepository.java`
- Test: `src/test/java/dit/hua/gr/backend/service/PasswordResetTokensTest.java`

**Interfaces:**
- Produces: `PasswordResetTokens.generate(): String` (43 χαρακτήρες base64url), `PasswordResetTokens.hash(String token): String` (64 hex χαρακτήρες).
- Produces: `User.getTokenVersion(): int`, `User.setTokenVersion(int)`.
- Produces: `UserRepository.findByEmailIgnoreCase(String): Optional<User>`.
- Produces: `PasswordResetToken(User user, String tokenHash, Instant expiresAt)` με `getUser()`, `getExpiresAt()`, `isUsed()`, `markUsed(Instant)`.
- Produces: `PasswordResetTokenRepository.findByTokenHash(String): Optional<PasswordResetToken>`, `countByUserAndCreatedAtAfter(User, Instant): long`, `findByUserAndUsedAtIsNull(User): List<PasswordResetToken>`, `deleteByCreatedAtBefore(Instant)`.

- [x] **Step 1: Failing test.** `generateGivesDistinctUrlSafeTokens`: 1000 κλήσεις, όλες διαφορετικές, κάθε μία `matches("[A-Za-z0-9_-]{43}")`. `hashIsStableSha256Hex`: `hash("abc")` ισούται με `ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad` και διαφέρει από `hash("abd")`.
- [x] **Step 2:** `./mvnw -q test -Dtest=PasswordResetTokensTest`. Αναμένεται αποτυχία: η κλάση δεν υπάρχει.
- [x] **Step 3:** Υλοποίησε το `PasswordResetTokens` (στατικές μέθοδοι, `SecureRandom` με `Base64.getUrlEncoder().withoutPadding()`, `MessageDigest` SHA-256).
- [x] **Step 4:** Migration `V14`: πίνακας `password_reset_tokens(id bigserial pk, user_id int not null references users(id) on delete cascade, token_hash char(64) not null unique, expires_at timestamptz not null, used_at timestamptz, created_at timestamptz not null)` με ευρετήριο στο `user_id`, και `alter table users add column token_version integer not null default 0`. Πρόσθεσε τα πεδία και τις μεθόδους στα entities και στα repositories που ορίζει το Interfaces.
- [x] **Step 5:** Ξανατρέξε το test (PASS) και το `AuthIT`, για να δεις ότι η migration δεν χαλά την εκκίνηση.
- [x] **Step 6: Commit** `feat(auth): add storage for hashed password reset tokens`.

### Task 2: Ο σύνδεσμος δεν αποθηκεύεται και δεν γράφεται σε log

**Files:**
- Modify: `service/EmailService.java:60-80`, `src/main/resources/application-dev.properties:34`
- Test: `src/test/java/dit/hua/gr/backend/service/EmailServiceTest.java`

**Interfaces:**
- Consumes: `EmailService.sendPasswordResetEmail(String to, String username, String resetToken)` (ίδια υπογραφή).
- Produces: η γραμμή `mail` με `mailType = PASSWORD_RESET` έχει `content` όπου ο σύνδεσμος έχει αντικατασταθεί από το κείμενο `[ο σύνδεσμος δεν αποθηκεύεται]`. Το μήνυμα που φεύγει προς τον SMTP server παραμένει πλήρες.

- [x] **Step 1: Failing tests.** `passwordResetMailRowOmitsTheLink`: μετά την κλήση με token `SECRET-TOKEN-123`, το `Mail` που αποθηκεύτηκε δεν περιέχει `SECRET-TOKEN-123` ούτε `/reset-password`, αλλά περιέχει το `[ο σύνδεσμος δεν αποθηκεύεται]`. `passwordResetMessageStillCarriesTheLink`: το `SimpleMailMessage` που πήρε ο `JavaMailSender` περιέχει το token. `failureLogDoesNotCarryTheToken`: με `mailSender` που πετά εξαίρεση με το token στο μήνυμά της, το log του `EmailService` (μέσω `ListAppender`) δεν περιέχει το token.
- [x] **Step 2:** `./mvnw -q test -Dtest=EmailServiceTest`. Αναμένεται αποτυχία στα δύο πρώτα.
- [x] **Step 3:** Στο `sendPasswordResetEmail`, αποθήκευσε στο `Mail` το σώμα με το `resetUrl` αντικατεστημένο, και γράψε στο log μόνο την κλάση της εξαίρεσης, όχι το `getMessage()`.
- [x] **Step 4:** Στο `application-dev.properties` γράψε `spring.mail.properties.mail.debug=${MAIL_DEBUG:false}`, γιατί το debug του JavaMail τυπώνει ολόκληρο το μήνυμα. Αν το αλλάζεις στο `docker/docker-compose.yml`, μόνο για τοπικό debugging.
- [x] **Step 5:** Ξανατρέξε το `EmailServiceTest` (PASS) και το `MailConfigIT`.
- [x] **Step 6: Commit** `fix(mail): keep password reset links out of stored messages and logs`.

### Task 3: Αίτημα επαναφοράς (`POST /api/password/forgot`)

**Files:**
- Create: `service/PasswordResetService.java`, `service/RequestRateLimiter.java`, `controller/PasswordResetController.java`, `dto/ForgotPasswordRequest.java`
- Modify: `config/SecurityConfig.java:51` (`permitAll` για `/api/password/**`), `exception/ErrorCode.java` (`TOO_MANY_REQUESTS`, `RESET_TOKEN_INVALID`), `exception/GlobalExceptionHandler.java` (αντιστοίχιση `TOO_MANY_REQUESTS` σε 429, αν δεν καλύπτεται ήδη από το `ApiException`)
- Test: `src/test/java/dit/hua/gr/backend/api/PasswordResetApiIT.java`

**Interfaces:**
- Produces: `ForgotPasswordRequest(@NotBlank @Email String email)`.
- Produces: `PasswordResetService.requestReset(String email): void`, που δεν πετά ποτέ για άγνωστο email.
- Produces: `RequestRateLimiter(int max, Duration window)` με `tryAcquire(String key): boolean`, και `Clock` από το υπάρχον `ClockConfig`.
- Produces: `POST /api/password/forgot` με `202`, σώμα `{"status":"ACCEPTED"}`, πάντα το ίδιο.

- [x] **Step 1: Failing tests** στο `PasswordResetApiIT` (με spy στο `EmailService`):
  - `knownAndUnknownEmailGetIdenticalResponses`: ίδιο status και ίδιο σώμα.
  - `knownEmailGetsExactlyOneMailWithAWorkingLink`: ένα `sendPasswordResetEmail`, και το token που πέρασε υπάρχει στη βάση μόνο ως hash.
  - `unknownEmailSendsNothing`.
  - `emailLookupIgnoresCase` (Review Focus 1): αίτημα με `ANA@EXAMPLE.COM` για λογαριασμό `ana@example.com` στέλνει email.
  - `unapprovedAccountGetsTheMailToo`: λογαριασμός με `isVerified=false` παίρνει email.
  - `secondRequestInvalidatesTheFirstToken` (Review Focus 3): μετά από δύο αιτήματα, το πρώτο token είναι `used` και το `POST /api/password/reset` με αυτό δίνει `400 RESET_TOKEN_INVALID` (ο έλεγχος ολοκληρώνεται στο Task 4).
  - `fourthRequestInAnHourSendsNothingButAnswersTheSame`.
  - `eleventhRequestFromOneIpIsRejectedWith429`.
  - `malformedEmailIs400`.
- [x] **Step 2:** `./mvnw -q test -Dtest=PasswordResetApiIT`. Αναμένεται αποτυχία (404).
- [x] **Step 3:** Υλοποίησε `requestReset`: βρες τον χρήστη με `findByEmailIgnoreCase`. Αν δεν υπάρχει ή έχει ήδη 3 αιτήματα στην τελευταία ώρα, γύρνα χωρίς να κάνεις τίποτα. Αλλιώς ακύρωσε τα προηγούμενα ανενεργά tokens του με `markUsed` (οι γραμμές μένουν, γιατί από αυτές μετριέται το όριο), αποθήκευσε νέο με λήξη `now + 30 λεπτά` και δώσε το email για αποστολή σε `TaskExecutor`, μετά το commit. Γραμμές παλαιότερες από 24 ώρες σβήνονται στην ίδια κλήση.
- [x] **Step 4:** Ο controller παίρνει το IP από το `request.getRemoteAddr()`. Ρύθμισε `server.forward-headers-strategy=framework` στο `application.properties`, ώστε πίσω από nginx να μετράει το πραγματικό IP, και πρόσθεσε test για την ύπαρξη της ρύθμισης στο `MailConfigIT` ή σε νέο μικρό test.
- [x] **Step 5:** Ξανατρέξε το `PasswordResetApiIT` (PASS) και το `PermissionMatrixIT`.
- [x] **Step 6: Commit** `feat(auth): request a password reset link by email`.

### Task 4: Ολοκλήρωση και ακύρωση συνεδριών (`POST /api/password/reset`)

**Files:**
- Create: `dto/ResetPasswordRequest.java`
- Modify: `service/PasswordResetService.java`, `controller/PasswordResetController.java`, `service/JwtService.java:82-93`, `filter/JwtAuthenticationFilter.java:50-60`
- Test: `PasswordResetApiIT.java`, `JwtServiceTest.java`, `JwtFilterIT.java`

**Interfaces:**
- Produces: `ResetPasswordRequest(@NotBlank String token, @NotBlank @Size(min = 8, max = 100) String password)`.
- Produces: `PasswordResetService.resetPassword(String token, String newPassword): void`, με `ApiException(400, RESET_TOKEN_INVALID)` για άγνωστο, ληγμένο ή χρησιμοποιημένο token.
- Produces: `JwtService.extractTokenVersion(String token): int` (λείπει το claim: `0`). Το `generateToken` γράφει το claim `tv` από το `user.getTokenVersion()`.
- Produces: `POST /api/password/reset` με `204`.

- [x] **Step 1: Failing tests:**
  - `validTokenChangesThePasswordAndOldPasswordStopsWorking`: login με το νέο παίρνει 200, με το παλιό 401.
  - `tokenCannotBeUsedTwice` (Review Focus 2): δεύτερη κλήση `400 RESET_TOKEN_INVALID`, ο κωδικός μένει αυτός της πρώτης.
  - `expiredTokenIsRejected`: με ρολόι που προχωρά 31 λεπτά.
  - `unknownTokenIsRejectedWithTheSameBody`.
  - `shortOrLongPasswordIs400AndKeepsTheTokenUsable` (Review Focus 4): 7 και 101 χαρακτήρες, μετά επιτυχής χρήση του ίδιου token.
  - `jwtIssuedBeforeTheResetIs401AfterIt`: token από login πριν την επαναφορά παίρνει 401 σε `/api/home` ή σε άλλο προστατευμένο endpoint, και νέο login δουλεύει.
  - `resetDoesNotApproveAPendingAccount`: μετά την επαναφορά η είσοδος δίνει `403 ACCOUNT_PENDING`.
  - `otherTokensOfTheUserAreInvalidatedAfterReset`.
  - Στο `JwtServiceTest`: `tokenWithoutTvClaimReadsAsZero`. Στο `JwtFilterIT`: `tokenWithStaleTvIs401`.
- [x] **Step 2:** Τρέξε τις τρεις κλάσεις. Αναμένεται αποτυχία.
- [x] **Step 3:** Υλοποίησε το `resetPassword` σε ένα transaction: βρες το token με το hash, έλεγξε λήξη και `used_at`, κωδικοποίησε τον κωδικό με τον υπάρχοντα `PasswordEncoder`, αύξησε `tokenVersion`, κάνε `markUsed` σε αυτό και σε όλα τα υπόλοιπα ανενεργά tokens του χρήστη. Το `findByTokenHash` να παίρνει pessimistic write lock, για να μην περάσουν δύο ταυτόχρονα αιτήματα με το ίδιο token.
- [x] **Step 4:** Στο `JwtAuthenticationFilter`, μετά το `isValid`, απόρριψε το αίτημα με το ίδιο 401 που δίνει σήμερα ένα ληγμένο token, όταν `extractTokenVersion(token) != user.getTokenVersion()`. Έλεγξε στο `GlobalExceptionHandler.write` και στο frontend ότι ο κωδικός που επιστρέφεται οδηγεί σε αποσύνδεση και όχι σε σιωπηλό σφάλμα.
- [x] **Step 5:** Ξανατρέξε `PasswordResetApiIT`, `JwtServiceTest`, `JwtFilterIT`, `AuthIT` (όλα PASS).
- [x] **Step 6: Commit** `feat(auth): set a new password and end older sessions`.

### Task 5: Οθόνες «Ξέχασα τον κωδικό» και «Νέος κωδικός»

**Files:**
- Create: `frontend/src/api/password.ts`, `frontend/src/pages/ForgotPassword.tsx`, `frontend/src/pages/ResetPassword.tsx`, `frontend/src/pages/__tests__/ForgotPassword.test.tsx`, `frontend/src/pages/__tests__/ResetPassword.test.tsx`
- Modify: `frontend/src/App.jsx` (δύο δημόσιες διαδρομές), `frontend/src/pages/Login.jsx` (σύνδεσμος κάτω από το πεδίο κωδικού), `frontend/src/i18n/el.ts`, `frontend/src/i18n/errors.ts`

**Interfaces:**
- Produces: `requestPasswordReset(email: string): Promise<void>` και `resetPassword(token: string, password: string): Promise<void>` στο `api/password.ts`, με το κοινό `api` της εφαρμογής και χωρίς Authorization header.
- Produces: διαδρομές `/forgot-password` και `/reset-password?token=…`.
- Κείμενα ελληνικά στο `el.auth`: τίτλοι, ετικέτες, μήνυμα επιτυχίας του αιτήματος (ίδιο για κάθε email· από τις 29-11-2026 αναφέρει τη διεύθυνση, κρύβει τη φόρμα και εξηγεί λήξη και όριο), μήνυμα για άκυρο ή ληγμένο σύνδεσμο, και για `TOO_MANY_REQUESTS`. Φόρτωσε το `greek-persona` μόνο αν χρειαστεί να γραφτεί μεγάλο κείμενο.

- [x] **Step 1: Failing tests (Vitest).**
  - `ForgotPassword`: η υποβολή καλεί το `requestPasswordReset` και δείχνει το ίδιο μήνυμα επιτυχίας για οποιοδήποτε email, και το `429` δείχνει το μήνυμα ορίου.
  - `ResetPassword`: χωρίς `token` στο URL δείχνει μήνυμα άκυρου συνδέσμου και κανένα πεδίο· ασυμφωνία των δύο πεδίων κωδικού μπλοκάρει την υποβολή· `RESET_TOKEN_INVALID` δείχνει το ελληνικό μήνυμα· επιτυχία οδηγεί στο `/login`.
  - `tokenIsRemovedFromTheUrlAfterLoad` (Review Focus 5): μετά το mount το `window.location.search` δεν περιέχει το token και η υποβολή το στέλνει από τη μνήμη του component.
- [x] **Step 2:** `npx vitest run src/pages/__tests__/ForgotPassword.test.tsx src/pages/__tests__/ResetPassword.test.tsx` (από τον φάκελο `frontend`). Αναμένεται αποτυχία.
- [x] **Step 3:** Υλοποίησε τα δύο pages με τα ίδια components και τον ίδιο σκελετό σελίδας με το `Login` και το `Register`: ετικέτες συνδεδεμένες με πεδία, `aria-live` για μηνύματα, κουμπί που κλειδώνει κατά την υποβολή. Στο `ResetPassword` διάβασε το token μία φορά και κάλεσε `history.replaceState` για να αφαιρεθεί από το URL.
- [x] **Step 4:** Πρόσθεσε τον σύνδεσμο στο `Login.jsx`, τις διαδρομές στο `App.jsx` και τα κλειδιά στο `errors.ts` (`RESET_TOKEN_INVALID`, `TOO_MANY_REQUESTS`). Έλεγξε ότι τα `Login.test.jsx` και `App.test.jsx` εξακολουθούν να περνούν.
- [x] **Step 5:** `npx tsc --noEmit` και τα tests του Step 2 (PASS).
- [x] **Step 6: Commit** `feat(auth): add forgot and reset password screens`.

### Task 6: E2E μέσω MailHog και κλείσιμο φάσης

**Files:**
- Create: `frontend/e2e/support/mailhog.ts`, `frontend/e2e/flows/password-reset.spec.ts`
- Modify: `docs/superpowers/plans/2026-11-28-audit-closure.md` (tick στα checkbox της B2), `docs/audit/2026-11-audit.md` (γραμμή για την επαναφορά κωδικού)

**Interfaces:**
- Produces: `latestMailTo(address: string, timeoutMs?: number): Promise<{ subject: string; body: string }>`, που διαβάζει το `E2E_MAILHOG_URL` (προεπιλογή `http://localhost:8032`) από το `/api/v2/search?kind=to&query=…`, αποκωδικοποιεί quoted-printable και δείχνει καθαρά σφάλμα αν το MailHog δεν απαντά.

- [x] **Step 1: Test.** `password-reset.spec.ts` με λογαριασμό που δημιουργεί το ίδιο το spec (όπως το `accounts.spec.ts`):
  1. `/login`, «Ξέχασα τον κωδικό», υποβολή του email, βλέπει το ουδέτερο μήνυμα.
  2. Το MailHog έχει email με ελληνικό θέμα «Επαναφορά κωδικού στο ErgoHub». Εξάγεται ο σύνδεσμος.
  3. Άνοιγμα συνδέσμου, ορισμός νέου κωδικού, σύνδεση με τον νέο.
  4. Ο παλιός κωδικός αποτυγχάνει, και το token που πάρθηκε πριν την επαναφορά δίνει 401 σε προστατευμένο endpoint.
  5. Δεύτερη χρήση του ίδιου συνδέσμου δείχνει το μήνυμα άκυρου συνδέσμου.
  6. Λογαριασμός σε αναμονή: η επαναφορά δουλεύει, η είσοδος στέλνει στη σελίδα αναμονής.
  7. Μέσω του admin API `/api/mail/user/{email}` η απόκριση δεν περιέχει το token.
- [x] **Step 2:** Rebuild του :3010 με όλες τις αλλαγές (`../ergohub-assistant.sh` και το build του stack όπως στη B1), μετά `npx playwright test e2e/flows/password-reset.spec.ts`. Αν το backend του :3010 δεν στέλνει στο MailHog της πόρτας 8032, ρύθμισε το `SPRING_MAIL_HOST` και την πόρτα και πες το στον owner πριν συνεχίσεις.
- [x] **Step 3:** Πλήρης σουίτα μία φορά: `./mvnw verify`, `npx vitest run`, `npx playwright test`. Ένα screenshot ανά νέα οθόνη, σε light και dark, και έλεγχος a11y με το υπάρχον `a11y.spec.ts` (πρόσθεσε τις δύο νέες διαδρομές στη λίστα του).
- [x] **Step 4:** Tick στα checkbox της B2 στο πλάνο κλεισίματος και ενημέρωση της γραμμής του audit.
- [x] **Step 5: Commit** `test(auth): cover password reset end to end through MailHog` και ξεχωριστό `docs(audit): close the password reset item`.
- [x] **Step 6:** Prompt για την επόμενη συνεδρία (B3). Χωρίς push.

## Κριτήριο αποδοχής

Ο χρήστης ζητά επαναφορά, παίρνει ελληνικό email στο MailHog, ορίζει νέο κωδικό, ο παλιός κωδικός και κάθε παλιό token σταματούν να δουλεύουν, ο σύνδεσμος δεν ξαναχρησιμοποιείται, και ούτε ο πίνακας `mail`, ούτε τα logs, ούτε οι αποκρίσεις του `/api/mail/*` περιέχουν token.

## Ρίσκα και όρια

- Το όριο ανά IP είναι στη μνήμη: με πολλά replicas ισχύει ανά replica. Το όριο ανά λογαριασμό είναι στη βάση και ισχύει παντού. Αρκεί για τώρα, και δεν προστίθεται Redis.
- Το `token_version` ακυρώνει όλες τις συνεδρίες του χρήστη, όχι μόνο τις «άλλες». Και η συνεδρία που πιθανόν είναι ανοιχτή στο ίδιο browser ζητά νέα σύνδεση, που είναι το αναμενόμενο μετά από αλλαγή κωδικού.
- Η αλλαγή κωδικού από συνδεδεμένο χρήστη (profile) δεν υπάρχει σήμερα και δεν μπαίνει εδώ. Όταν προστεθεί, θα αυξάνει το ίδιο `token_version`.
- Το admin API `/api/mail/*` εξακολουθεί να είναι χωρίς σελιδοποίηση μέχρι τη B3. Η B2 φροντίζει μόνο να μη βγαίνει από εκεί το token.
