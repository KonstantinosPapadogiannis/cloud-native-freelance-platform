# Φάση 2α: ασφάλεια backend και κύκλος ζωής project: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Να κλείσουν όλα τα ευρήματα ασφάλειας και κύκλου ζωής του audit που ανήκουν στο 2α (A-01..A-06, A-07, S-01..S-06, P-xx, V-xx, AP-xx, L-xx, R-01, NT-02), ώστε κάθε ✗ του πίνακα δικαιωμάτων να δίνει 403 ή 409 και το `scripts/audit/live_audit.py` να μη δείχνει κανένα FAIL για αυτά.

**Architecture:** Ένα κεντρικό `GlobalExceptionHandler` (`ProblemDetail` + `code`), ένα bean `access` για ownership checks μέσα σε `@PreAuthorize`, και μία `ProjectStateMachine` που είναι ο μόνος τρόπος να αλλάξει το `status` ενός project. Οι controllers επιστρέφουν DTOs, ποτέ entities. Ο χρήστης προσδιορίζεται από το `Authentication`, όχι από το path.

**Tech Stack:** Spring Boot 3.4.1, Java 21, Spring Security 6 (JWT, jjwt 0.12.6), JPA, PostgreSQL (H2 στα tests), Flyway (νέο), `spring-boot-starter-validation` (νέο), JUnit 5, MockMvc, `spring-security-test`.

**Spec:** `docs/audit/2026-11-audit.md` (ενότητες 2, 3, 5, 6) και ο πίνακας δικαιωμάτων του εγκεκριμένου πλάνου `/home/papadooo/.claude/plans/design-prompt-redesign-md-hazy-puppy-of-349ead1e-4629-49ed-97f6-a74d3ab049f6.md`.

## Global Constraints

- Branch `redesign`. Πριν από κάθε commit: `git branch --show-current` (αν γράφει `main`, σταματάς).
- Commits στα αγγλικά, Conventional Commits, imperative, subject ≤ 72 χαρακτήρες, με body. Ένα λογικό βήμα ανά commit. Χωρίς `Co-Authored-By` ή οποιοδήποτε AI attribution.
- Δεν γίνεται push, merge ή PR. Δεν γίνεται stage των `.claude/` και `skills-lock.json`.
- Κώδικας, σχόλια και commits στα αγγλικά. Μηνύματα σφαλμάτων προς το UI είναι μόνο `code` (το ελληνικό κείμενο το φτιάχνει το frontend στη φάση 7).
- Package `dit.hua.gr.backend`. Maven wrapper: `./mvnw`. Τα tests τρέχουν με profile `test` (H2, `create-drop`).
- Τα κρυφά στοιχεία του κώδικα (JWT key, κωδικός mail) δεν αντιγράφονται σε κανένα αρχείο, log ή commit message. Το παλιό JWT key θεωρείται καμένο: η τιμή παραγωγής αλλάζει (rotation).
- Τα endpoints με `{username}` στο path μένουν ως aliases που ελέγχουν `username == principal`. Σβήνονται στη φάση 8.
- Εκτός 2α: ειδοποιήσεις και chat (2β), προφίλ και κριτικές (2γ), ergohub-mcp (2δ).

## Review Focus

1. Admin που διαγράφει ή επεξεργάζεται project/χρήστη: να μη σπάει με 500 όταν υπάρχουν εξαρτημένες αιτήσεις (αναμένεται 200/204 ή 409 με `code`, ποτέ 500).
2. Token έγκυρο αλλά ο χρήστης διαγράφηκε ή ανακλήθηκε η έγκρισή του: 401/403, ποτέ 500 ή πρόσβαση.
3. Δύο ταυτόχρονες αποδοχές αιτήσεων στο ίδιο project: ακριβώς μία πετυχαίνει, η άλλη παίρνει 409 `PROJECT_WRONG_STATE`.
4. Ένα deadline που ήδη πέρασε στη δημοσίευση, `budget` ≤ 0, κενός τίτλος, description > 255 χαρακτήρες: 400 με `code` `VALIDATION_FAILED`, ποτέ 500.
5. Request με σπασμένο ή κενό JSON body, ή με άγνωστο `status` enum: 400, ποτέ 500.

---

## File Structure

| Αρχείο | Ευθύνη |
|---|---|
| `pom.xml` | + `spring-boot-starter-validation`, + `flyway-core`, + `flyway-database-postgresql` |
| `src/main/resources/application.properties` | `jwt.secret`, `spring.flyway.*`, `app.mail.*` από env |
| `src/main/resources/application-test.properties` | `jwt.secret` δοκιμών, `spring.flyway.enabled=false` |
| `src/main/resources/db/migration/V2__project_description_text.sql` | `description` σε `text` |
| `exception/ApiException.java`, `exception/ErrorCode.java`, `exception/GlobalExceptionHandler.java` | ενιαία μορφή σφαλμάτων |
| `security/AccessService.java` (bean `access`) | `isProjectOwner`, `isApplicant`, `canDownloadCv`, `canViewProject` |
| `service/ProjectStateMachine.java` | οι επιτρεπτές μεταβάσεις κατάστασης |
| `service/ProjectExpiryJob.java` | `@Scheduled` PENDING/APPROVED→EXPIRED |
| `dto/…` | `RegisterRequest`, `LoginRequest`, `AuthResponse`, `ProjectRequest`, `ProjectUpdateRequest`, `ProjectDetailDTO`, `ReasonRequest`, `ApplicationDTO` (υπάρχει), `ApplyRequest`, `AdminUserRequest`, `ReportRequest`, `UserDetailDTO` |
| `controller/*`, `service/*`, `config/*`, `filter/*` | τροποποιήσεις ανά task |
| `src/test/java/.../support/ApiTestBase.java` | κοινή βάση `@SpringBootTest` + MockMvc + helpers |
| `src/test/java/.../api/*IT.java` | integration tests ανά θέμα |

---

### Task 1: Test infrastructure και ενιαία μορφή σφαλμάτων

**Files:**
- Modify: `pom.xml`, `src/main/resources/application-test.properties`, `config/SecurityConfig.java`
- Create: `exception/ApiException.java`, `exception/ErrorCode.java`, `exception/GlobalExceptionHandler.java`, `src/test/java/dit/hua/gr/backend/support/ApiTestBase.java`, `src/test/java/dit/hua/gr/backend/api/ErrorFormatIT.java`

**Interfaces:**
- Produces:
  - `enum ErrorCode { VALIDATION_FAILED, NOT_FOUND, FORBIDDEN, UNAUTHENTICATED, ACCOUNT_PENDING, USERNAME_TAKEN, EMAIL_TAKEN, PROJECT_WRONG_STATE, NOT_PROJECT_OWNER, APPLICATION_DUPLICATE, APPLICATION_WRONG_STATE, REASON_REQUIRED, INTERNAL }`
  - `class ApiException extends RuntimeException { ApiException(HttpStatus status, ErrorCode code, String detail) }` με getters `getStatus()`, `getCode()`.
  - `ApiTestBase` (abstract, `@SpringBootTest @AutoConfigureMockMvc @ActiveProfiles("test")`): `User createUser(String username, Role role, boolean verified)`, `String tokenFor(User u)`, `Project createProject(User client, ProjectStatus status)`, πεδίο `MockMvc mvc`, `ObjectMapper json`.
  - Κάθε σφάλμα έχει JSON `{type,title,status,detail,code}` (`application/problem+json`).

- [ ] **Step 1: Βεβαιώσου ότι τρέχει το build.** Run: `./mvnw -v && ./mvnw -q test -Dtest=JwtServiceTest`. Expected: Maven δηλώνει Java 21. Αν δηλώνει 17 (το σύστημα έχει 17.0.21), βρες JDK 21 (`ls /usr/lib/jvm`) και εξήγαγε `JAVA_HOME`. Αν δεν υπάρχει JDK 21, σταμάτα και ρώτα τον χρήστη (είναι εγκατάσταση λογισμικού).
- [ ] **Step 2: Πρόσθεσε στο `pom.xml`** τα `spring-boot-starter-validation`, `flyway-core`, `flyway-database-postgresql` (εκδόσεις από το Spring Boot BOM). Στο `application-test.properties` πρόσθεσε `spring.flyway.enabled=false` και `jwt.secret=` με 64 τυχαίους χαρακτήρες δοκιμών.
- [ ] **Step 3: Γράψε το failing test `ErrorFormatIT`.**
  - `unknownUrlReturnsProblemJson404`: `GET /api/does-not-exist` με έγκυρο token → status 404, `$.code == "NOT_FOUND"`, content type `application/problem+json`.
  - `noTokenReturns401WithCode`: `GET /api/project/my-projects` χωρίς token → 401, `$.code == "UNAUTHENTICATED"` (S-04).
  - `brokenJsonReturns400`: `POST /api/register` με σώμα `{` → 400, `$.code == "VALIDATION_FAILED"`.
  - `serverErrorHidesDetails`: ένα endpoint που ρίχνει `RuntimeException("secret")` (δοκιμαστικός controller μόνο στο test source) → 500, `$.code == "INTERNAL"`, το body δεν περιέχει τη λέξη `secret`.
- [ ] **Step 4: Run.** `./mvnw -q test -Dtest=ErrorFormatIT`. Expected: FAIL (λείπει ο handler· το 404 σήμερα δίνει 500 ή κενό body).
- [ ] **Step 5: Υλοποίησε** τον `GlobalExceptionHandler` (`@RestControllerAdvice`) που χειρίζεται `ApiException`, `MethodArgumentNotValidException`, `HttpMessageNotReadableException`, `NoResourceFoundException`/`NoHandlerFoundException`, `AccessDeniedException` (403 `FORBIDDEN`), `ObjectOptimisticLockingFailureException` (409) και `Exception` (500 `INTERNAL`, με log στο server αλλά χωρίς λεπτομέρειες στο body). Στο `SecurityConfig` όρισε `authenticationEntryPoint` που γράφει το ίδιο JSON με 401 `UNAUTHENTICATED`, και `permitAll` για `/error`.
- [ ] **Step 6: Run.** `./mvnw -q test`. Expected: PASS όλο το suite (οι υπάρχουσες Mockito δοκιμές δεν επηρεάζονται).
- [ ] **Step 7: Commit.** `git branch --show-current` → `redesign`. Μήνυμα: `feat(api): return RFC 7807 problem details with a stable error code`.

---

### Task 2: Μυστικά από env και JwtAuthenticationFilter

**Files:**
- Modify: `service/JwtService.java`, `filter/JwtAuthenticationFilter.java`, `BackendApplication.java`, `src/main/resources/application.properties`, `docker/docker-compose.yml`, `.env.example` (αν υπάρχει), `src/test/java/.../service/JwtServiceTest.java`
- Test: `src/test/java/dit/hua/gr/backend/api/JwtFilterIT.java`

**Interfaces:**
- Consumes: `ApiTestBase`, `ErrorCode.UNAUTHENTICATED` (Task 1).
- Produces: `JwtService(@Value("${jwt.secret}") String secret)` (κατασκευαστής με παράμετρο)· `application.properties`: `jwt.secret=${JWT_SECRET}`, `app.mail.username=${MAIL_USERNAME}`, `app.mail.password=${MAIL_PASSWORD}`.

- [ ] **Step 1: Failing tests `JwtFilterIT`.**
  - `garbageTokenReturns401NotThrows`: `Authorization: Bearer abc` → 401 `UNAUTHENTICATED` (A-02/S-05).
  - `expiredTokenReturns401`: token με `exp` στο παρελθόν → 401.
  - `tokenOfDeletedUserReturns401`: έγκυρο token, ο χρήστης διαγράφεται από το repo → 401.
  - `tokenOfRevokedUserReturns403`: χρήστης με `isVerified=false` μετά την έκδοση του token → 403 `ACCOUNT_PENDING` (το check `isEnabled` γίνεται σε κάθε request, όχι μόνο στο login).
  - Προσαρμογή `JwtServiceTest`: `new JwtService("test-secret-64-chars…")`.
- [ ] **Step 2: Run** `./mvnw -q test -Dtest='JwtFilterIT,JwtServiceTest'`. Expected: FAIL (δεν μεταγλωττίζεται ο constructor, και το filter δεν πιάνει εξαιρέσεις).
- [ ] **Step 3: Υλοποίησε.** Στο `JwtService` αφαίρεσε τη σταθερά και διάβασε το secret από `@Value`· αν είναι κενό ή < 32 bytes, η εφαρμογή αποτυγχάνει στο startup με ξεκάθαρο μήνυμα. Στο `JwtAuthenticationFilter` πιάσε `JwtException`/`IllegalArgumentException` και συνέχισε χωρίς authentication (το entry point δίνει 401)· μετά τη φόρτωση του χρήστη έλεγξε `isEnabled()` και, αν είναι false, ρίξε 403 `ACCOUNT_PENDING` μέσω του ίδιου JSON writer.
- [ ] **Step 4: Mail.** Στο `BackendApplication.getJavaMailSender()` (profile `!dev`) διάβασε username και password από `app.mail.*` αντί για τις σταθερές. Βάλε τις μεταβλητές στο `docker/docker-compose.yml` ως `${JWT_SECRET}`, `${MAIL_USERNAME}`, `${MAIL_PASSWORD}` και στο `../ergohub-local.yml`/`.env` του χρήστη (δεν γράφεται η τιμή στο repo).
- [ ] **Step 5: Run** `./mvnw -q test`. Expected: PASS.
- [ ] **Step 6: Rotation.** Δημιούργησε νέο secret (`openssl rand -base64 48`) και δώσε το στον χρήστη να το βάλει στο `.env`. Σημείωσε στο `docs/audit/2026-11-audit.md` (ενότητα 5) ότι το παλιό κλειδί και ο κωδικός mail είναι στο git history και πρέπει να αλλάξουν στον πάροχο.
- [ ] **Step 7: Commit.** `fix(security): read the JWT and mail secrets from the environment`. Δεύτερο commit: `fix(auth): reject invalid tokens and revoked accounts in the JWT filter`.

---

### Task 3: Εγγραφή και σύνδεση (A-01..A-06)

**Files:**
- Modify: `controller/AuthenticationController.java`, `service/AuthenticationService.java`, `repository/UserRepository.java` (αν λείπει `existsBy…`)
- Create: `dto/RegisterRequest.java`, `dto/LoginRequest.java`
- Test: `src/test/java/dit/hua/gr/backend/api/AuthIT.java`

**Interfaces:**
- Consumes: `ApiException`, `ErrorCode`, `ApiTestBase`.
- Produces: `record RegisterRequest(@NotBlank @Size(min=3,max=50) String username, @NotBlank @Email String email, @NotBlank @Size(min=8,max=100) String password, @NotNull Role role)`· `record LoginRequest(@NotBlank String username, @NotBlank String password)`· `POST /api/register` → 201 με `{id, username, role, isVerified}` (χωρίς password, χωρίς token).

- [ ] **Step 1: Failing tests `AuthIT`.**
  - `registerAsAdminIsRejected`: `role=ADMIN` → 400 `VALIDATION_FAILED` και ο χρήστης δεν δημιουργείται (A-01).
  - `registerClientAndFreelancerSucceed`: 201, `isVerified == false`, το response δεν περιέχει `password`.
  - `duplicateUsernameReturns409UsernameTaken`, `duplicateEmailReturns409EmailTaken` (A-04· η σύγκριση email είναι case-insensitive).
  - `shortPasswordAndBadEmailReturn400WithFieldErrors` (A-05): `$.errors` λίστα με τα πεδία.
  - `loginUnapprovedReturns403AccountPending` (A-06), `loginWrongPasswordReturns401`, `loginApprovedReturnsTokenWithRoleAndIsVerified`.
- [ ] **Step 2: Run** `./mvnw -q test -Dtest=AuthIT`. Expected: FAIL.
- [ ] **Step 3: Υλοποίησε** τα DTOs, τους ελέγχους στο `AuthenticationService.register` (ρόλος μόνο CLIENT ή FREELANCER, διπλότυπα με `ApiException`) και αντικατάστησε το `@RequestBody User` με τα DTOs στον controller. Το password γίνεται bcrypt όπως σήμερα. Το `@Valid` μπαίνει σε κάθε request body.
- [ ] **Step 4: Run** `./mvnw -q test`. Expected: PASS.
- [ ] **Step 5: Commit.** `fix(auth): restrict registration roles and validate credentials`.

---

### Task 4: Αφαίρεση επικίνδυνων endpoints και ενιαίο CORS

**Files:**
- Delete: `controller/TestEmailController.java`
- Modify: `controller/NotificationController.java` (αφαίρεση `POST /test`), `controller/ApplicationController.java` (αφαίρεση catch-all `GET /api/{status}` και `DELETE /api/{applicationId}`), `config/SecurityConfig.java`, `config/WebConfig.java` (διαγράφεται το CORS mapping)
- Test: `src/test/java/dit/hua/gr/backend/api/RemovedEndpointsIT.java`

**Interfaces:**
- Consumes: `ApiTestBase`.
- Produces: τίποτα νέο· μόνο το `SecurityConfig` CORS bean μένει ως μοναδική πηγή.

- [ ] **Step 1: Failing tests `RemovedEndpointsIT`.**
  - `testEmailEndpointsAreGone`: `POST /api/test-email/send` και `/send-verification` με token CLIENT → 404 (S-01).
  - `notificationTestEndpointIsGone`: `POST /api/notifications/test` → 404 (NT-02).
  - `catchAllMappingsAreGone`: `GET /api/WAITING` και `DELETE /api/1` → 404 (S-06).
  - `corsDoesNotAllowWildcard`: preflight `OPTIONS /api/project/available` με `Origin: https://evil.example` → δεν υπάρχει `Access-Control-Allow-Origin: *` και ούτε επιτρέπεται το evil origin· το `http://localhost:3000` επιτρέπεται.
- [ ] **Step 2: Run** `./mvnw -q test -Dtest=RemovedEndpointsIT`. Expected: FAIL.
- [ ] **Step 3: Υλοποίησε** τις διαγραφές. Έλεγξε με `rg "test-email|notifications/test|TestEmail"` ότι ούτε το frontend ούτε το ergohub-mcp τα καλεί (αν τα καλεί, γράψε το στη σημείωση του commit).
- [ ] **Step 4: Run** `./mvnw -q test`. Expected: PASS.
- [ ] **Step 5: Commit.** `fix(security): remove test endpoints and catch-all application mappings`.

---

### Task 5: `access` bean, μηχανή καταστάσεων και ειδοποίηση λάθους κατάστασης

**Files:**
- Create: `security/AccessService.java`, `service/ProjectStateMachine.java`
- Modify: `model/Project.java` (νέα πεδία `statusReason` (text, nullable), `statusChangedAt` (Instant), `@Version Long version`), `service/ProjectService.java`
- Test: `src/test/java/dit/hua/gr/backend/service/ProjectStateMachineTest.java` (Mockito/plain), `src/test/java/dit/hua/gr/backend/api/AccessServiceIT.java`

**Interfaces:**
- Consumes: `ApiException`, `ErrorCode`, `ApiTestBase`.
- Produces:
  - `@Service("access") class AccessService { boolean isProjectOwner(Long projectId); boolean isApplicant(Long applicationId); boolean canDownloadCv(Long applicationId); boolean canViewProject(Long projectId); }` (όλα διαβάζουν το `Authentication` από το `SecurityContextHolder`).
  - `class ProjectStateMachine { Project transition(Project p, ProjectStatus target, User actor, String reason) }` ρίχνει `ApiException(409, PROJECT_WRONG_STATE)` για μη επιτρεπτή μετάβαση και `ApiException(403, FORBIDDEN)` όταν ο ρόλος δεν επιτρέπεται. Μεταβάσεις: `PENDING→APPROVED|DENIED` (ADMIN, reason υποχρεωτικό → `REASON_REQUIRED` 400), `DENIED→PENDING` (ο client-κάτοχος), `APPROVED→IN_PROGRESS` (client-κάτοχος, καλείται μόνο από το accept), `APPROVED→EXPIRED` και `PENDING→EXPIRED` (μόνο job), `IN_PROGRESS→COMPLETED` (ADMIN, client-κάτοχος ή ο ανατεθειμένος freelancer).

- [ ] **Step 1: Failing unit test `ProjectStateMachineTest`** (πίνακας τιμών, parameterized): κάθε επιτρεπτή μετάβαση πετυχαίνει με τον σωστό actor· κάθε άλλος συνδυασμός από τις 6×6 καταστάσεις ρίχνει 409· λάθος ρόλος ρίχνει 403· `PENDING→DENIED` χωρίς reason ρίχνει 400 `REASON_REQUIRED`· μετά από επιτυχία γράφονται `statusReason` και `statusChangedAt`.
- [ ] **Step 2: Failing test `AccessServiceIT`:** ο `isProjectOwner` είναι true μόνο για τον client του project· ο `canDownloadCv` true για ADMIN, τον client του project και τον αιτούντα, false για τρίτο freelancer και για τρίτο client.
- [ ] **Step 3: Run** `./mvnw -q test -Dtest='ProjectStateMachineTest,AccessServiceIT'`. Expected: FAIL.
- [ ] **Step 4: Υλοποίησε** τα δύο beans και τα νέα πεδία στο `Project`. Ο `@Version` δίνει optimistic locking για το AP-15 (Task 8).
- [ ] **Step 5: Run** `./mvnw -q test`. Expected: PASS.
- [ ] **Step 6: Commit.** `feat(project): add a project state machine and an access service`.

---

### Task 6: Project API με DTOs, έλεγχο κατόχου και validation

**Files:**
- Create: `dto/ProjectRequest.java`, `dto/ProjectUpdateRequest.java`, `dto/ProjectDetailDTO.java`, `dto/ReasonRequest.java`, `service/ProjectMapper.java`, `src/main/resources/db/migration/V2__project_description_text.sql`
- Modify: `controller/ProjectController.java`, `service/ProjectService.java`, `repository/ProjectRepository.java`, `model/Project.java` (`description` ως `@Column(columnDefinition = "text")`), `application.properties` (`spring.flyway.baseline-on-migrate=true`, `spring.flyway.baseline-version=1`)
- Test: `src/test/java/dit/hua/gr/backend/api/ProjectApiIT.java`

**Interfaces:**
- Consumes: `AccessService`, `ProjectStateMachine`, `ApiException`.
- Produces:
  - `record ProjectRequest(@NotBlank @Size(max=150) String title, @NotBlank @Size(max=5000) String description, @NotNull @Positive BigDecimal budget, @NotNull @Future LocalDate deadline)` (τα ακριβή ονόματα και οι τύποι πεδίων ακολουθούν το υπάρχον `PostProjectDTO`).
  - `record ProjectUpdateRequest(title, description, budget, deadline)` χωρίς `client`, `freelancer`, `status` (P-12/P-13).
  - `record ReasonRequest(@NotBlank @Size(max=1000) String reason)`.
  - `ProjectMapper.toDetail(Project): ProjectDetailDTO` (μία μόνο υλοποίηση αντί για τα 7 αντίγραφα).
  - Endpoints: `GET /api/project/id/{id}` (`@PreAuthorize("@access.canViewProject(#id)")`), `PUT /api/project/{id}/approve` και `/deny` (`hasRole('ADMIN')`, body `ReasonRequest`), `PUT /api/project/{id}` (`@access.isProjectOwner(#id)` ή ADMIN, μόνο σε PENDING/DENIED για client), `DELETE /api/project/{id}` (ίδιος κανόνας).

- [ ] **Step 1: Ruling για το `description` (V-04).** Δεν υπάρχει migration tool και το `ddl-auto=update` δεν αλλάζει τύπο υπάρχουσας στήλης. Απόφαση: προσθέτουμε Flyway με baseline (το υπάρχον σχήμα = version 1) και ένα V2 με `ALTER TABLE IF EXISTS project ALTER COLUMN description TYPE text;` (το `IF EXISTS` κάνει το migration ακίνδυνο σε φρέσκια βάση, όπου το Hibernate δημιουργεί ήδη `text`). Το `ddl-auto=update` μένει για τα νέα πεδία μέχρι τη φάση 2γ. Κόστος αν είναι λάθος: ένα extra dependency και το `baseline` πρέπει να ελεγχθεί σε αντίγραφο της βάσης πριν από production. Έλεγξε το όνομα πίνακα από το `@Table`/ονοματοδοσία του entity πριν γράψεις το SQL.
- [ ] **Step 2: Failing tests `ProjectApiIT`** (ένα test ανά ✗ του πίνακα).
  - Δημοσίευση: `postAsFreelancerReturns403`, `postAsAdminReturns403`, `postWithPastDeadlineNegativeBudgetOrBlankTitleReturns400` (V-01..V-03), `postWithLongDescriptionSucceeds` (V-04, 2000 χαρακτήρες), `postAsUnverifiedClientReturns403`.
  - Ιδιοκτησία: `otherClientCannotUpdateReturns403NotProjectOwner`, `otherClientCannotDeleteReturns403`, `clientCannotUpdateApprovedProjectReturns409`, `updateIgnoresStatusClientAndFreelancerInBody` (P-12/P-13: στέλνεται `status=COMPLETED` και `client` άλλου, και το project μένει ίδιο).
  - Έγκριση: `approveWithoutReasonReturns400ReasonRequired`, `approveAsClientReturns403`, `approveTwiceReturns409`, `approveWritesReasonAndStatusChangedAt`, `denyThenResubmitByClientGoesBackToPending`.
  - Ορατότητα: `freelancerCannotGetPendingProjectById404or403` (P-06), `freelancerTitleSearchHidesPendingAndDenied` (P-07/P-08), `clientSeesOwnPendingProject`, `otherClientCannotSeeProject`.
  - DTO: `responsesNeverContainPasswordOrNestedUserGraph` (P-03/P-05: το JSON του by-id και του approve δεν περιέχει `password` ούτε `authorities`, και το μέγεθος είναι < 5 KB).
  - Μορφή: `unknownStatusEnumInBodyReturns400`, `emptyBodyReturns400`.
- [ ] **Step 3: Run** `./mvnw -q test -Dtest=ProjectApiIT`. Expected: FAIL.
- [ ] **Step 4: Υλοποίησε** τα DTOs, τον mapper, τους ελέγχους και το Flyway. Όλες οι αλλαγές `status` περνούν μόνο από το `ProjectStateMachine`. Το `/title/{t}` φιλτράρει σε APPROVED, εκτός από project όπου ο καλών είναι ο ανατεθειμένος ή αιτών. Η JPQL του `ProjectRepository` γράφεται καθαρά (το `"THEN 4" + "WHEN"` μένει να διορθωθεί χωρίς αλλαγή συμπεριφοράς).
- [ ] **Step 5: Run** `./mvnw -q test`. Expected: PASS.
- [ ] **Step 6: Commit** σε δύο βήματα: `feat(db): add Flyway baseline and store project descriptions as text`, μετά `fix(project): enforce ownership, state rules and DTO responses`.

---

### Task 7: Αιτήσεις: ταυτότητα από το Authentication, διπλότυπα, κατάσταση

**Files:**
- Create: `dto/ApplyRequest.java`
- Modify: `controller/ApplicationController.java`, `service/ApplicationService.java`, `model/Application.java` (`@Table(uniqueConstraints = @UniqueConstraint(columnNames = {"project_id","freelancer_id"}))`), `repository/ApplicationRepository.java`
- Test: `src/test/java/dit/hua/gr/backend/api/ApplicationApiIT.java`

**Interfaces:**
- Consumes: `AccessService`, `ProjectStateMachine`, `ProjectMapper`.
- Produces:
  - `POST /api/projects/{id}/applications` (FREELANCER, body `ApplyRequest(@Size(max=2000) String coverLetter)`, optional multipart `cv`), 201 με `ApplicationDTO`.
  - `GET /api/me/applications` (FREELANCER), `GET /api/me/project-applications` (CLIENT: αιτήσεις στα project του).
  - Aliases: `POST /api/project/{id}/apply/{username}[/with-cv]`, `GET /api/freelancer/{username}/my-applications`, `GET /api/client/{username}/my-applications` → 403 `FORBIDDEN` όταν `username != principal`, αλλιώς καλούν την ίδια υλοποίηση.
  - `PUT /api/application/{id}/approve|reject`: `@access.isProjectOwnerOfApplication(#id)` (πρόσθεσε τη μέθοδο στο `AccessService`).

- [x] **Step 1: Failing tests `ApplicationApiIT`.**
  - IDOR: `aliasWithOtherUsernameReturns403` για κάθε alias (AP-03, AP-09, AP-10).
  - Apply: `applyAsClientReturns403`, `applyToPendingProjectReturns409ProjectWrongState` (AP-05), `applyTwiceReturns409ApplicationDuplicate` (AP-02/AP-04), `applyWithCoverLetterTooLongReturns400`.
  - Accept: `otherClientCannotAcceptReturns403` (AP-14), `acceptMovesProjectToInProgressAndAssignsFreelancer`, `acceptRejectsOtherWaitingApplications`, `acceptOnNonApprovedProjectReturns409` (AP-15), `secondAcceptOnSameProjectReturns409`, `concurrentAcceptsLeaveExactlyOneWinner` (δύο threads, ένα 200 και ένα 409· Review Focus 3).
  - Reject: `rejectByOwnerOk`, `rejectByOtherClientReturns403`.
  - Admin: `adminDeletingProjectWithApplicationsDoesNotReturn500` (Review Focus 1).
- [x] **Step 2: Run** `./mvnw -q test -Dtest=ApplicationApiIT`. Expected: FAIL.
- [x] **Step 3: Υλοποίησε.** Η αποδοχή ανοίγει transaction, φορτώνει το project με `@Version`, καλεί `ProjectStateMachine.transition(project, IN_PROGRESS, …)`, ορίζει freelancer και απορρίπτει τις υπόλοιπες WAITING αιτήσεις. Το `ObjectOptimisticLockingFailureException` μετατρέπεται σε 409 από το Task 1. Η ειδοποίηση των απορριφθέντων αιτούντων ΔΕΝ γίνεται εδώ (2β). Το unique constraint προστατεύει επιπλέον από race στο apply.
- [x] **Step 4: Run** `./mvnw -q test`. Expected: PASS.
- [x] **Step 5: Commit.** `feat(applications): identify the applicant from the token and block duplicates`. Δεύτερο: `fix(applications): check ownership and project state on accept and reject`.

---

### Task 8: Λήψη CV, ολοκλήρωση, αναφορές

**Files:**
- Modify: `controller/ApplicationController.java` (`download-cv`), `config/SecurityConfig.java` (αφαίρεση `permitAll` για `/api/application/*/download-cv`), `controller/ProjectController.java` (`complete`), `controller/ReportController.java`, `service/ReportService.java`
- Create: `dto/ReportRequest.java`, `dto/ReportDTO.java`
- Test: `src/test/java/dit/hua/gr/backend/api/CvCompleteReportIT.java`

**Interfaces:**
- Consumes: `AccessService.canDownloadCv`, `ProjectStateMachine`.
- Produces: `GET /api/application/{id}/download-cv` με `@PreAuthorize("@access.canDownloadCv(#id)")`, χωρίς `Access-Control-Allow-Origin: *`· `PUT /api/project/{id}/complete` χωρίς `{username}`· `record ReportRequest(@NotNull Long projectId, @NotBlank @Size(max=2000) String reason, Long reportedUserId)`.

- [x] **Step 1: Failing tests `CvCompleteReportIT`.**
  - `downloadCvWithoutTokenReturns401` (AP-07), `downloadCvByOtherFreelancerReturns403`, `…ByOtherClientReturns403` (AP-08), `…ByApplicantClientOwnerAndAdminReturns200`, `downloadCvResponseHasNoWildcardCors`.
  - `completeFromApprovedReturns409` (L-01), `completeByUnrelatedFreelancerReturns403` (L-02), `completeByAssignedFreelancerClientAndAdminReturns200`.
  - `reportByUnrelatedUserReturns403` (R-01), `reportByClientOfProjectOk`, `reportResponseHasNoUserEntities`, `reportWithBlankReasonReturns400`.
- [x] **Step 2: Run** `./mvnw -q test -Dtest=CvCompleteReportIT`. Expected: FAIL.
- [x] **Step 3: Υλοποίησε.** Το report ελέγχει ότι ο καλών είναι ο client, ο ανατεθειμένος freelancer ή αιτών του project. Επιστρέφει `ReportDTO` (id, projectId, reporterUsername, reason, status, createdAt).
- [x] **Step 4: Run** `./mvnw -q test`. Expected: PASS.
- [x] **Step 5: Commit.** `fix(applications): authorize CV downloads by owner and applicant`. Δεύτερο: `fix(project): complete only from IN_PROGRESS by related users`. Τρίτο: `fix(report): require a relation to the project and return a DTO`.

---

### Task 9: Admin endpoints χρηστών (S-02, A-07)

**Files:**
- Create: `dto/AdminUserRequest.java`, `dto/UserDetailDTO.java`, `dto/VerifyRequest.java`
- Modify: `controller/UserController.java`, `service/UserService.java`
- Test: `src/test/java/dit/hua/gr/backend/api/AdminUserIT.java`

**Interfaces:**
- Produces: `record AdminUserRequest(@NotBlank username, @Email email, @Size(min=8) String password /*nullable στο update*/, @NotNull Role role)`· `record VerifyRequest(@NotNull Boolean verified, @NotBlank @Size(max=1000) String reason)`· `PUT /api/user/{username}/verify` παίρνει `VerifyRequest`· όλα τα `GET`/`POST`/`PUT` επιστρέφουν `UserDetailDTO(id, username, email, role, isVerified, createdAt)`.

- [x] **Step 1: Failing tests `AdminUserIT`.**
  - `createUserHashesPasswordAndUserCanLogin` (S-02: δημιουργία από admin και μετά `POST /api/login` με επιτυχία).
  - `updateUserWithoutPasswordKeepsHash`, `updateUserWithPasswordRehashes`.
  - `getUserByIdNeverReturnsPassword` (A-07), `getUnknownUsernameReturns404NotEmptyDto`.
  - `verifyWithoutReasonReturns400ReasonRequired`, `verifyAsNonAdminReturns403`, `verifyTogglesIsVerifiedAndStoresReason`.
  - `deleteUserWithProjectsDoesNotReturn500` (Review Focus 1: είτε 409 `FORBIDDEN`-τύπου με λόγο είτε διαγραφή με cascade, ο κανόνας ορίζεται εδώ: 409 αν ο χρήστης έχει project σε IN_PROGRESS, αλλιώς διαγραφή).
- [x] **Step 2: Run** `./mvnw -q test -Dtest=AdminUserIT`. Expected: FAIL.
- [x] **Step 3: Υλοποίησε** τα DTOs και το bcrypt στο `UserService.createUser/updateUser`. Προσθήκη πεδίου `createdAt` (Instant) στο `User` (το UserCard του frontend το χρειάζεται στη φάση 4).
- [x] **Step 4: Run** `./mvnw -q test`. Expected: PASS.
- [x] **Step 5: Commit.** `fix(admin): hash passwords and return DTOs from the user endpoints`.

---

### Task 10: Λήξη project με `@Scheduled`

**Files:**
- Create: `service/ProjectExpiryJob.java`
- Modify: `BackendApplication.java` (`@EnableScheduling`), `repository/ProjectRepository.java` (`findByStatusInAndDeadlineBefore`)
- Test: `src/test/java/dit/hua/gr/backend/service/ProjectExpiryJobIT.java`

**Interfaces:**
- Consumes: `ProjectStateMachine.transition`.
- Produces: `void ProjectExpiryJob.expireOverdue()` με `@Scheduled(cron = "${app.expiry.cron:0 0 * * * *}", zone = "Europe/Athens")`.

- [x] **Step 1: Failing test.** `overdueApprovedAndPendingProjectsBecomeExpired`: project APPROVED με deadline χθες → `EXPIRED` μετά το `expireOverdue()`. `inProgressAndCompletedAreUntouched`: IN_PROGRESS με deadline χθες μένει ίδιο. `futureDeadlineIsUntouched`. `jobIsIdempotent`: δεύτερη κλήση δεν αλλάζει τίποτα και δεν ρίχνει εξαίρεση.
- [x] **Step 2: Run** `./mvnw -q test -Dtest=ProjectExpiryJobIT`. Expected: FAIL.
- [x] **Step 3: Υλοποίησε** το job (system actor που η state machine δέχεται μόνο γι' αυτή τη μετάβαση).
- [x] **Step 4: Run** `./mvnw -q test`. Expected: PASS.
- [x] **Step 5: Commit.** `feat(project): expire overdue projects with a scheduled job`.

---

### Task 11: Πίνακας δικαιωμάτων ως ένα test, live audit και καθαρισμός

**Files:**
- Test: `src/test/java/dit/hua/gr/backend/api/PermissionMatrixIT.java`
- Modify: `frontend/src/services/FreelancerServices.jsx:75` (P-11), `docs/audit/2026-11-audit.md` (νέα ενότητα «Αποτελέσματα μετά το 2α»), σημεία με `System.out/System.err` στα αρχεία που άγγιξαν τα Tasks 1-10

**Interfaces:**
- Consumes: όλα τα προηγούμενα endpoints.

- [x] **Step 1: Test `PermissionMatrixIT`** (parameterized, μία γραμμή ανά κελί του πίνακα δικαιωμάτων με ✗ και ανά λάθος κατάσταση). Κάθε γραμμή: `(ρόλος, method, path, κατάσταση project, αναμενόμενο status)`. Χωρίς καμία γραμμή ✗ που να περνά με 2xx.
- [x] **Step 2: Run** `./mvnw -q test`. Expected: PASS ολόκληρο το suite, και καταγραφή του αριθμού των tests.
- [x] **Step 3: Frontend (P-11).** Διόρθωσε τον `FreelancerServices.jsx:75` ώστε να καλεί `/api/project/freelancer/my-projects`. Run: `cd frontend && npx vitest run`. Expected: 310 tests PASS (όπως στη φάση 1).
- [x] **Step 4: Ζωντανό audit.** Ξαναχτίσε και σήκωσε το stack: `docker compose -p ergohub -f docker/docker-compose.yml -f ../ergohub-local.yml build backend && docker compose -p ergohub -f docker/docker-compose.yml -f ../ergohub-local.yml up -d`. Τρέξε `python3 scripts/audit/live_audit.py` (credentials admin από τον χρήστη, όχι από το repo). Expected: κάθε check που ανήκει στο 2α είναι OK. Τα checks των N-xx, C-xx, NT-01, NT-03 και των προφίλ μένουν FAIL και καταγράφονται ως «2β/2γ».
- [x] **Step 5: Καθάρισε** τα `System.out`/`System.err` στα αρχεία που άγγιξε το 2α (αντικατάσταση με SLF4J). Μην πειράξεις αρχεία των 2β.
- [x] **Step 6: Commit.** `test(api): add a permission matrix test and record the phase 2a audit results`.

---

## Self-review

**Spec coverage.** A-01..A-06 → Task 3· A-02/S-05 → Task 2· A-07, S-02 → Task 9· S-01, S-06, NT-02 → Task 4· S-03, S-04 → Task 1· P-03/P-05/P-06/P-07/P-08/P-12/P-13, V-01..V-04 → Task 6 (V-04 με το Flyway ruling)· P-11 → Task 11· AP-02/04/05 → Task 7· AP-03/09/10 (aliases) → Task 7· AP-07/08 → Task 8· AP-14/15 → Task 7· L-01/L-02 → Task 8· R-01 → Task 8· EXPIRED → Task 10· JWT/mail secrets → Task 2· CORS διπλό → Task 4. Εκτός 2α: N-xx, NT-01, NT-03, C-xx (2β), προφίλ και κριτικές (2γ), ergohub-mcp (2δ).

**Ανοιχτά σημεία που ο εκτελεστής αποφασίζει και καταγράφει ως ruling:** η πολιτική διαγραφής χρήστη με projects (Task 9), η ακριβής ονοματοδοσία πεδίων των `ProjectRequest`/`ApplicationDTO` (ακολουθεί τα υπάρχοντα DTOs), και το αν ο unique constraint των αιτήσεων περνά σε βάση με ήδη υπάρχοντα διπλότυπα (έλεγχος σε αντίγραφο πριν από production).

**Αλλαγές που σπάνε συμβατότητα:** το `POST /api/register` δεν επιστρέφει πια token ούτε το entity, και τα `PUT /approve|deny|verify` απαιτούν `reason`. Το frontend (φάση 4) και το ergohub-mcp (2δ) πρέπει να ακολουθήσουν· μέχρι τότε οι παλιές σελίδες θα δείχνουν σφάλμα στις ενέργειες έγκρισης. Αυτό είναι γνωστό και αποδεκτό για το branch `redesign`.
