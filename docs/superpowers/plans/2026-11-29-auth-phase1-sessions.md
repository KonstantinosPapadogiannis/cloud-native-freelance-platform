# Φάση 1: συνεδρίες και αδράνεια 30 λεπτών, πλάνο υλοποίησης

> **Για όποιον εκτελεί το πλάνο:** χρησιμοποίησε το superpowers:executing-plans, χωρίς subagents. Τα βήματα έχουν checkbox (`- [ ]`). Το design εγκρίθηκε από τον owner στις 29-11-2026.

**Στόχος:** Κάθε σύνδεση γίνεται γραμμή στον πίνακα `auth_sessions`. Το JWT τη δείχνει με το claim `sid`, και ο server απορρίπτει το token όταν η γραμμή ανακληθεί, λήξει ή μείνει 30 λεπτά χωρίς πραγματική δραστηριότητα.

**Αρχιτεκτονική:** Μία υπηρεσία (`AuthSessionService`) ανοίγει, ελέγχει, ανανεώνει και ανακαλεί συνεδρίες με ελεγχόμενο `Clock`. Το `JwtAuthenticationFilter` ρωτά την υπηρεσία σε κάθε αίτημα, χωρίς να ανανεώνει τίποτα. Μόνο το `POST /api/session/activity` ανανεώνει, και το καλεί το frontend όταν ο χρήστης πληκτρολογεί, κουνά το ποντίκι, αγγίζει ή κυλά τη σελίδα. Το chat socket κρατά το `sid` του token του και κλείνει με `4401` στο επόμενο heartbeat όταν η συνεδρία πάψει να ισχύει.

**Stack:** Spring Boot 3.4, Flyway, JPA, JJWT, JUnit με `ApiTestBase`, Testcontainers PostgreSQL, React 19 με Vitest, `radix-ui`, Playwright.

**Spec:** [2026-11-29-auth-methods-design.md](../specs/2026-11-29-auth-methods-design.md), ενότητες 4, 6, 11, 12. Οδικός χάρτης: [2026-11-29-auth-methods-roadmap.md](2026-11-29-auth-methods-roadmap.md).

## Αποφάσεις

| Θέμα | Απόφαση |
|---|---|
| Ρυθμίσεις | `app.session.idle-timeout=${APP_SESSION_IDLE_TIMEOUT:PT30M}`, `app.session.max-lifetime=PT24H`, `app.session.purge-cron=${APP_SESSION_PURGE_CRON:0 15 * * * *}`. Στο test profile `app.session.purge-cron=-`. |
| Πότε ισχύει μια συνεδρία | Υπάρχει, ανήκει στον χρήστη του token, `revoked_at` κενό, `expires_at > now` και `last_activity_at + idle > now`. Η κατάσταση είναι `ACTIVE`, `IDLE` ή `ENDED`. Το `IDLE` ελέγχεται τελευταίο: μια συνεδρία που είναι ταυτόχρονα ανακληθείσα και αδρανής είναι `ENDED`. |
| Κωδικοί σφάλματος | Αδρανής συνεδρία: `401 SESSION_IDLE`. Χωρίς `sid`, ανακληθείσα, ληγμένη, άγνωστη ή ξένη: `401 UNAUTHENTICATED`, όπως σήμερα για ληγμένο token. |
| Πού γράφεται το 401 | Το φίλτρο **δεν** απαντά το ίδιο. Αφήνει τον χρήστη μη συνδεδεμένο και βάζει τον κωδικό στο request attribute `JwtAuthenticationFilter.REJECTION`. Το `authenticationEntryPoint` τον διαβάζει. Έτσι τα `permitAll` endpoints (`/api/login`, `/api/public/**`) δουλεύουν και με νεκρό token, όπως σήμερα. |
| Σειρά ελέγχων στο φίλτρο | υπογραφή και `exp` → χρήστης → `tv` → συνεδρία → έγκριση (`ACCOUNT_PENDING`). Μια νεκρή συνεδρία δεν φανερώνει την κατάσταση έγκρισης. |
| Ανανέωση | Ένα `UPDATE ... WHERE id = :id AND user_id = :user AND revoked_at IS NULL AND expires_at > :now AND last_activity_at > :idleCutoff`. Αδρανής συνεδρία δεν ξαναζωντανεύει. Δεν υπάρχει race ανάμεσα σε έλεγχο και εγγραφή. |
| Χρόνος που απομένει | `min(last_activity_at + idle, expires_at) - now`, σε δευτερόλεπτα, ποτέ αρνητικός. |
| JWT | `generateToken(User, AuthSession)`: `iat = created_at`, `exp = expires_at`, claims `role`, `isVerified`, `tv` όπως πριν, και `sid`. Το `generateToken(User)` αφαιρείται, ώστε να μην εκδίδεται token χωρίς συνεδρία. |
| Καθαρισμός | Κάθε ώρα: `DELETE` γραμμών με `expires_at < now` ή `revoked_at IS NOT NULL`. Οι αδρανείς μένουν μέχρι το `expires_at`, ώστε το επόμενο αίτημα να πάρει `SESSION_IDLE` και όχι γενικό `UNAUTHENTICATED`. |
| Αποσύνδεση | `POST /api/logout` → `204`, ανακαλεί μόνο τη συνεδρία του token. Οι άλλες συσκευές του χρήστη μένουν συνδεδεμένες. |
| Chat socket | Το `sid` μπαίνει στο attribute `ChatRealtime.SESSION_KEY`. Η σάρωση του heartbeat (κάθε 20 δευτ.) κάνει **ένα** query για όλα τα `sid` των ανοιχτών sockets και κλείνει με `4401` όσα δεν είναι ενεργά. Το ίδιο ελέγχεται στα frames του client και πριν από κάθε event. |
| Frontend: χρόνοι | Η προειδοποίηση ανοίγει `min(120 δευτ., idle/2)` πριν από τη λήξη, άρα στα 28 λεπτά. Η δραστηριότητα αναφέρεται το πολύ μία φορά ανά `min(60 δευτ., idle/4)`. Με idle 30 λεπτών: μία φορά το λεπτό. Οι μικρότερες τιμές υπάρχουν μόνο για το E2E. |
| Frontend: καρτέλες | Κοινά κλειδιά στο `localStorage`: `ergohub.session.deadline` (epoch ms), `ergohub.session.reported` (epoch ms της τελευταίας αναφοράς). Οι άλλες καρτέλες τα ακούν με το event `storage`. Όταν το `token` σβηστεί σε άλλη καρτέλα, η καρτέλα πηγαίνει στο `/login`. |
| Frontend: λήξη | Καμία καρτέλα δεν αποσυνδέεται μόνο από τον δικό της μετρητή. Στη λήξη ρωτά `GET /api/session`. Αν πάρει `200` (άλλη καρτέλα ανανέωσε), συνεχίζει. Αν πάρει `401 SESSION_IDLE`, ο interceptor την στέλνει στο `/login?idle=<λεπτά>`. |
| Αδρανοποίηση υπολογιστή | Ο μετρητής συγκρίνει `Date.now()` με το deadline. Επιπλέον, κενό πάνω από 5 δευτ. ανάμεσα σε δύο ticks ή επιστροφή της καρτέλας σε ορατή κατάσταση φέρνει αμέσως έλεγχο στον server. |
| Διάλογος | `AlertDialog` του `radix-ui`. Όσο είναι ανοιχτός, η γενική δραστηριότητα δεν μετρά. Μόνο το «Παραμονή στη σύνδεση» ανανεώνει. Η αντίστροφη μέτρηση έχει `role="timer"`, ώστε ο αναγνώστης οθόνης να διαβάζει τίτλο και περιγραφή μία φορά και όχι κάθε δευτερόλεπτο. |
| Μήνυμα σύνδεσης | `?idle=N` με ακέραιο 1 έως 1440. Αλλιώς αγνοείται. «λεπτό» για 1, «λεπτά» για τα υπόλοιπα. |
| Λάθος κωδικός | Το μήνυμα της ενότητας 11 για λάθος κωδικό **δεν** αλλάζει τώρα. Αναφέρει Google, GitHub και Microsoft, που δεν υπάρχουν ακόμη. Μπαίνει στη Φάση 3. |

## Global Constraints

- Branch `redesign`, ένα commit ανά λογική αλλαγή, Conventional Commits στα αγγλικά, χωρίς AI attribution, χωρίς push. Πριν από κάθε commit: `git branch --show-current`, `git status`, `git diff --cached`, `git log --oneline -5`. Γίνεται stage μόνο ό,τι είναι δικό μας.
- `POST /api/login`: ίδιο σώμα αιτήματος και απάντησης (`token`, `role`, `isVerified`).
- Τα migrations μόνο προσθέτουν. Πριν δημιουργηθεί το αρχείο ελέγχεται ο τελευταίος αριθμός στο `src/main/resources/db/migration`, γιατί τρέχει παράλληλα δουλειά για το RAG. Σήμερα τελευταίο είναι το V14, άρα το νέο είναι V15, εκτός αν έχει πιαστεί.
- Πριν από το πρώτο start του :3010 με το νέο migration: `pg_dump` σε `../ergohub-backups/` (έξω από το repo).
- Κανένα JWT ή `sid` σε URL ή log.
- UI στα ελληνικά, στο `frontend/src/i18n/el.ts`. Κώδικας, σχόλια και commits στα αγγλικά.
- Όσο δουλεύεις τρέχει μόνο η κλάση ή το αρχείο που αγγίζεις. Πλήρης σουίτα στο τέλος (Task 9).

## Review Focus

1. **Νεκρό token σε δημόσιο endpoint.** Ένα token με αδρανή συνεδρία, σε `/api/login` ή `/api/public/**`, δεν πρέπει να δώσει 401. Test στο Task 2 (`deadTokenStillReachesPublicEndpoints`).
2. **Αδρανής συνεδρία που ξαναζωντανεύει.** Ένα `POST /api/session/activity` μετά τα 30 λεπτά πρέπει να πάρει `401 SESSION_IDLE` και όχι να ανανεώσει. Test στο Task 2 (`activityAfterIdleIsRejected`).
3. **`sid` άλλου χρήστη.** Ένα token με σωστή υπογραφή αλλά `sid` άλλου λογαριασμού απορρίπτεται. Test στο Task 2 (`sidOfAnotherUserIs401`).
4. **Δύο καρτέλες, η μία ενεργή.** Η αδρανής καρτέλα δεν αποσυνδέει τον χρήστη όταν η άλλη ανανέωσε. Test στο Task 6 (`asksTheServerBeforeSigningOut`).
5. **Αποσύνδεση με ήδη αδρανή συνεδρία.** Το κουμπί «Αποσύνδεση» δεν πρέπει να δείξει μήνυμα αδράνειας ούτε να κολλήσει όταν το `POST /api/logout` απαντήσει 401 ή αποτύχει. Test στο Task 5 (`logoutSignsOutEvenWhenTheServerRefuses`).

---

### Task 1: πίνακας `auth_sessions`, υπηρεσία συνεδριών και claim `sid`

**Files:**
- Create: `src/main/resources/db/migration/V15__auth_sessions.sql`
- Create: `src/main/java/dit/hua/gr/backend/model/AuthSession.java`, `model/SessionMethod.java`
- Create: `src/main/java/dit/hua/gr/backend/repository/AuthSessionRepository.java`
- Create: `src/main/java/dit/hua/gr/backend/service/AuthSessionService.java`
- Modify: `service/JwtService.java`, `service/AuthenticationService.java`, `src/main/resources/application.properties`, `application-test.properties`
- Test: `src/test/java/dit/hua/gr/backend/service/AuthSessionServiceTest.java`, `JwtServiceTest.java`, `AuthenticationServiceTest.java`

**Interfaces:**
- Produces:
  - `enum SessionMethod { PASSWORD, GOOGLE, GITHUB, MICROSOFT, PASSKEY }`
  - `AuthSession(UUID id, Integer userId, SessionMethod method, Instant createdAt, Instant expiresAt)`, με `lastActivityAt = createdAt`. Getters για όλα, `getRevokedAt()`.
  - `AuthSessionService`:
    - `String start(User user, SessionMethod method)`: γραμμή και JWT.
    - `SessionState state(UUID sid, int userId)`, με `enum SessionState { ACTIVE, IDLE, ENDED }`.
    - `SessionStatus status(UUID sid)` και `SessionStatus touch(UUID sid, int userId)`. Το `touch` πετά `ApiException(401, SESSION_IDLE)` όταν δεν ενημερωθεί γραμμή.
    - `void revoke(UUID sid, int userId)`, `Set<UUID> active(Collection<UUID> sids)`, `int purge()` (`@Scheduled`), `Duration idleTimeout()`.
    - `record SessionStatus(long idleTimeoutSeconds, long expiresInSeconds)`.
  - `JwtService.generateToken(User user, AuthSession session)` και `Optional<UUID> extractSessionId(String token)`: κενό όταν λείπει ή δεν είναι UUID.
  - `ErrorCode.SESSION_IDLE`.

- [x] **Step 1: Γράψε το `AuthSessionServiceTest`** σε H2 (`@DataJpaTest` με `@Import(AuthSessionService.class)`, `JwtService` με το test secret, `MutableClock` ως εσωτερική κλάση του test). Χρήστης από `UserRepository`.
  - `startStoresASessionAndPutsItsIdInTheToken`: `extractSessionId(token)` ίσο με το id της γραμμής, `method = PASSWORD`, `expiresAt = now + 24h`.
  - `sessionIsActiveUntilThirtyIdleMinutes`: `state` = `ACTIVE` στα 29:59, `IDLE` στα 30:00.
  - `touchMovesTheIdleDeadline`: `touch` στα 20' → `expiresInSeconds = 1800`. Στα 49:59 `ACTIVE`, στα 50:00 `IDLE`.
  - `touchAfterIdleThrowsSessionIdle`: στα 31' το `touch` πετά `ApiException` με `SESSION_IDLE`, και το `last_activity_at` μένει ίδιο.
  - `remainingNeverPassesTheMaxLifetime`: `touch` ανά 25' ως τις 23:50 → `expiresInSeconds = 600`. Στις 24:00 `ENDED`.
  - `revokedAndForeignSessionsAreEnded`: μετά το `revoke`, `ENDED`. Το `state(sid, otherUserId)` είναι `ENDED`. Άγνωστο UUID: `ENDED`.
  - `activeReturnsOnlyLiveSessions`: από {ενεργή, αδρανή, ανακληθείσα, άγνωστη} επιστρέφει μόνο την ενεργή.
  - `purgeDeletesExpiredAndRevokedButKeepsIdle`.
- [x] **Step 2: Τρέξε** `./mvnw -q test -Dtest=AuthSessionServiceTest`. Αναμένεται: compilation failure.
- [x] **Step 3: Υλοποίησε** entity, repository (`@Modifying @Query` για `touch`, `revoke`, `deleteEnded`), service και `ErrorCode.SESSION_IDLE`. Το `userId` είναι απλή στήλη `Integer`, χωρίς `@ManyToOne`, ώστε το φίλτρο να μη φορτώνει lazy proxies. Migration:

```sql
-- One row per sign-in. A JWT names its row in the sid claim and stops working once the row is revoked,
-- expired or idle for longer than app.session.idle-timeout.
CREATE TABLE auth_sessions (
    id               UUID        PRIMARY KEY,
    user_id          INTEGER     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    method           VARCHAR(16) NOT NULL
        CONSTRAINT auth_sessions_method_check CHECK (method IN ('PASSWORD', 'GOOGLE', 'GITHUB', 'MICROSOFT', 'PASSKEY')),
    created_at       TIMESTAMPTZ NOT NULL,
    last_activity_at TIMESTAMPTZ NOT NULL,
    expires_at       TIMESTAMPTZ NOT NULL,
    revoked_at       TIMESTAMPTZ
);

CREATE INDEX idx_auth_sessions_user ON auth_sessions (user_id);
CREATE INDEX idx_auth_sessions_expires ON auth_sessions (expires_at);
```

- [x] **Step 4: Προσάρμοσε** `JwtServiceTest` (tokens από `generateToken(user, session)`, νέο test `tokenCarriesSidAndTheSessionLifetime`, `extractSessionId` κενό για token χωρίς `sid` και για `sid = "x"`) και `AuthenticationServiceTest` (mock του `AuthSessionService.start(user, PASSWORD)`). Το `AuthenticationService.authenticate` καλεί το `start`.
- [x] **Step 5: Τρέξε** `./mvnw -q test -Dtest='AuthSessionServiceTest,JwtServiceTest,AuthenticationServiceTest'`. Αναμένεται: PASS. Το `ApiTestBase` δεν κάνει compile ακόμη. Διορθώνεται στο Task 2, στο ίδιο commit.

### Task 2: έλεγχος στο φίλτρο και endpoints συνεδρίας

**Files:**
- Modify: `filter/JwtAuthenticationFilter.java`, `config/SecurityConfig.java`, `src/test/java/.../support/ApiTestBase.java`
- Create: `controller/SessionController.java`, `dto/SessionDTO.java`
- Test: `src/test/java/.../api/SessionIT.java`, `JwtFilterIT.java`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `GET /api/session` και `POST /api/session/activity` → `200 {"idleTimeoutSeconds":1800,"expiresInSeconds":N}`.
  - `POST /api/logout` → `204`.
  - Request attribute `JwtAuthenticationFilter.SESSION_ID` (`UUID`) σε κάθε αίτημα που πέρασε, και `JwtAuthenticationFilter.REJECTION` (`ErrorCode`).
  - `ApiTestBase.tokenFor(User)` = `sessions.start(u, SessionMethod.PASSWORD)`. Το `ApiTestBase` εκθέτει και `MutableClock clock` μέσω `@Import(TestClockConfig.class)` (`@Primary Clock`, νέο αρχείο `support/TestClockConfig.java`). Κάθε test που το αλλάζει το επαναφέρει στο `@AfterEach`.

- [x] **Step 1: Γράψε το `SessionIT`** (`extends ApiTestBase`, MockMvc). Ο έλεγχος γίνεται στο `/api/project/my-projects` με χρήστη CLIENT, και το polling στο `/api/notifications/unread-count`.
  - `pollingDoesNotKeepAnIdleSessionAlive`: GET στα 10', 20', 29' → 200. Στα 30:01 → `401` με `$.code = SESSION_IDLE`.
  - `activityKeepsTheSessionAlive`: `POST /api/session/activity` στα 20' → `expiresInSeconds = 1800`. Στα 49' → 200. Στα 50:01 → `SESSION_IDLE`.
  - `statusReportsTimeLeftWithoutExtending`: `GET /api/session` στα 10' → `idleTimeoutSeconds = 1800`, `expiresInSeconds = 1200`. Στα 30:01 → `SESSION_IDLE`.
  - `activityAfterIdleIsRejected`: στα 31' το activity → `401 SESSION_IDLE`, και αμέσως μετά το GET → `401 SESSION_IDLE`.
  - `logoutRevokesOnlyThisSession`: δύο tokens του ίδιου χρήστη. `POST /api/logout` με το πρώτο → 204. Το πρώτο → `401 UNAUTHENTICATED`, το δεύτερο → 200.
  - `tokenWithoutSidIs401`: token με σωστή υπογραφή, `tv` και `role`, χωρίς `sid` → `401 UNAUTHENTICATED`.
  - `sidOfAnotherUserIs401`: token με `sub` του Β και `sid` του Α → `401 UNAUTHENTICATED`.
  - `endedSessionHidesThePendingState`: ανακληθείσα συνεδρία μη εγκεκριμένου χρήστη → `401`, όχι `403 ACCOUNT_PENDING`.
  - `deadTokenStillReachesPublicEndpoints`: με token αδρανούς συνεδρίας, `GET /api/public/stats` → 200 και `POST /api/login` (σωστά στοιχεία, χρήστης με BCrypt κωδικό) → 200 με νέο token.
- [x] **Step 2: Τρέξε** `./mvnw -q test -Dtest=SessionIT`. Αναμένεται: FAIL (404 στα νέα endpoints, 200 αντί για 401).
- [x] **Step 3: Υλοποίησε** τον έλεγχο στο φίλτρο με τη σειρά των Αποφάσεων. Το entry point γράφει `REJECTION`, ή `UNAUTHENTICATED` αν λείπει, με μήνυμα `"Session ended after inactivity"` για το `SESSION_IDLE`. Ο `SessionController` παίρνει το `sid` με `@RequestAttribute(JwtAuthenticationFilter.SESSION_ID)` και τον χρήστη με `@AuthenticationPrincipal User`.
- [x] **Step 4: Τρέξε** `./mvnw -q test -Dtest='SessionIT,JwtFilterIT,AuthIT,PasswordResetApiIT,PermissionMatrixIT'`. Αναμένεται: PASS.
- [x] **Step 5: Commit** (Tasks 1 και 2 μαζί, γιατί χωριστά το `ApiTestBase` δεν κάνει compile):
  `feat(auth): bind every JWT to a server session with a 30 minute idle limit`

### Task 3: δέσιμο και κλείσιμο του chat socket

**Files:**
- Modify: `config/ChatWebSocketHandler.java`, `service/ChatRealtime.java`
- Test: `config/ChatWebSocketHandlerTest.java`, `service/ChatRealtimeTest.java`, `api/ChatSocketIT.java`, `api/ChatSocketExpirySweepIT.java`

**Interfaces:**
- Consumes: `AuthSessionService.state(UUID, int)` και `active(Collection<UUID>)`, `JwtService.extractSessionId`.
- Produces: `ChatRealtime.SESSION_KEY = "chat.sessionId"`.

- [x] **Step 1: Γράψε τα tests.**
  - `ChatWebSocketHandlerTest.tokenWithoutLiveSessionIsRejected`: token χωρίς `sid` → close `4401`. Token με `sid` σε `IDLE` → close `4401`. Κανένα `register`.
  - `ChatRealtimeTest.sweepClosesSocketsWhoseSessionEnded`: δύο sockets, το `active(...)` επιστρέφει μόνο το ένα `sid` → κλείνει μόνο το άλλο, με `4401`, και το `active` καλείται **μία** φορά.
  - `ChatRealtimeTest.eventIsNotDeliveredToAnEndedSession`: `onEvent` με ανενεργό `sid` → κανένα `sendMessage`, close `4401`.
  - `ChatSocketIT.logoutClosesTheSocket`: σύνδεση, `POST /api/logout` με το ίδιο token, `realtime.heartbeat()` → close `4401`. Τα υπάρχοντα `jwt.generateToken(u)` γίνονται `sessions.start(u, SessionMethod.PASSWORD)`.
- [x] **Step 2: Τρέξε** `./mvnw -q test -Dtest='ChatWebSocketHandlerTest,ChatRealtimeTest'`. Αναμένεται: FAIL.
- [x] **Step 3: Υλοποίησε.** Στο `authenticate` το `sid` ελέγχεται μετά το `isValid`. Το `closeExpiredSessions` μαζεύει όλα τα `sid`, κάνει μία κλήση `active(...)` και κλείνει όσα λείπουν, πριν από τον υπάρχοντα έλεγχο του `tv`. Το `ensureAuthorized` και το `onEvent` ελέγχουν και το `sid`. Το `onEvent` κάνει μία κλήση για όλα τα targets.
- [x] **Step 4: Τρέξε** `./mvnw -q test -Dtest='ChatWebSocketHandlerTest,ChatRealtimeTest,ChatSocketIT,ChatSocketExpirySweepIT,ChatClusterPostgresIT'`. Αναμένεται: PASS.
- [x] **Step 5: Commit** `feat(chat): close a socket once its sign-in session ends`

### Task 4: διατήρηση των υπαρχόντων χρηστών από βάση V14

**Files:**
- Test: `src/test/java/dit/hua/gr/backend/service/SessionMigrationPostgresIT.java`

- [x] **Step 1: Γράψε το test** (`@Testcontainers(disabledWithoutDocker = true)`, `postgres:15-alpine`). Δεν φορτώνει context μέσω `@SpringBootTest`. Ανοίγει την εφαρμογή με `SpringApplicationBuilder` αφού στήσει τη βάση.
  - `Flyway.configure().dataSource(...).target("14").load().migrate()`.
  - Εισαγωγή `admin` (ADMIN, εγκεκριμένος), `anna` (CLIENT, εγκεκριμένη), `nikos` (FREELANCER, σε αναμονή), με BCrypt κωδικούς.
  - Εκκίνηση με profile `test` και `spring.datasource.*` του container, `spring.jpa.database-platform=org.hibernate.dialect.PostgreSQLDialect`, `spring.flyway.enabled=true`, `spring.jpa.hibernate.ddl-auto=none` (ώστε να αποδειχθεί ότι αρκούν τα migrations), `server.port=0`.
  - Assertions: `POST /api/login` για `admin` και `anna` → 200 με `sid`. `GET /api/session` με κάθε token → 200. `nikos` → `403 ACCOUNT_PENDING`. Λάθος κωδικός → 401. Μετά το κλείσιμο: ίδιο πλήθος χρηστών, ίδια hashes κωδικών, `flyway_schema_history` με V15. `DELETE FROM users WHERE username='anna'` σβήνει και τις συνεδρίες της.
- [x] **Step 2: Τρέξε** `./mvnw -q verify -Dit.test=SessionMigrationPostgresIT -Dtest=none -Dsurefire.failIfNoSpecifiedTests=false` (ή `-Dtest=SessionMigrationPostgresIT`, ανάλογα με το πώς τρέχουν τα `*IT` στο `pom.xml`). Αναμένεται: PASS. Αν το V15 είναι λάθος, εδώ αποτυγχάνει.
- [x] **Step 3: Commit** `test(auth): prove V14 accounts still sign in after the session migration`

### Task 5: frontend, API συνεδρίας, interceptor, αποσύνδεση και μήνυμα σύνδεσης

**Files:**
- Create: `frontend/src/api/session.ts`
- Modify: `frontend/src/api/client.ts`, `frontend/src/lib/session.ts`, `frontend/src/pages/Login.jsx`, `frontend/src/i18n/el.ts`, `frontend/e2e/support/longData.ts`
- Test: `frontend/src/api/__tests__/session.test.ts`, το υπάρχον test του `client.ts`, `frontend/src/pages/__tests__/Login.test.*` (όποιο υπάρχει)

**Interfaces:**
- Produces:
  - `interface SessionStatus { idleTimeoutSeconds: number; expiresInSeconds: number }`
  - `getSessionStatus(): Promise<SessionStatus>`, `reportActivity(): Promise<SessionStatus>`, μέσω του `api`.
  - `endServerSession(): Promise<void>` με `fetch` και `keepalive`, χωρίς τον interceptor. Δεν πετά ποτέ.
  - `client.ts`: `SessionEnd = 'expired' | 'pending' | 'idle'` και `setIdleTimeout(seconds: number): void`. Το `'idle'` πηγαίνει στο `/login?idle=<λεπτά>` (προεπιλογή 30).
  - `lib/session.ts`: `logout(): Promise<void>`.
  - `el.auth.signedOutIdle(minutes: number): string`, `el.session.*` (Task 6).

- [x] **Step 1: Γράψε τα tests.**
  - `client`: `401` με `code: 'SESSION_IDLE'` σε αίτημα με token → handler με `'idle'`. Απλό `401` → `'expired'` όπως πριν.
  - `session.test`: `logoutCallsTheServerThenClearsTheToken` (fetch `POST /api/logout` με `Authorization`, μετά `token` = null και μετάβαση στο `/login`). `logoutSignsOutEvenWhenTheServerRefuses` (fetch → 401 ή reject: ίδιο αποτέλεσμα, χωρίς `?idle`).
  - `Login`: `?idle=30` → «Αποσυνδέθηκες επειδή δεν υπήρχε δραστηριότητα για 30 λεπτά.». `?idle=1` → «… για 1 λεπτό.». `?idle=abc` και `?idle=99999` → κανένα μήνυμα.
- [x] **Step 2: Τρέξε** `cd frontend && npx vitest run src/api src/pages/__tests__/Login*`. Αναμένεται: FAIL.
- [x] **Step 3: Υλοποίησε.** Πρόσθεσε στο `answers` του `longData.ts`: `[/^\/api\/session$/, { idleTimeoutSeconds: 1800, expiresInSeconds: 1800 }]`, το ίδιο για `/api/session/activity`, και `[/^\/api\/logout$/, {}]`. Κείμενο:

```ts
signedOutIdle: (minutes: number) =>
  `Αποσυνδέθηκες επειδή δεν υπήρχε δραστηριότητα για ${minutes} ${minutes === 1 ? 'λεπτό' : 'λεπτά'}.`,
```

- [x] **Step 4: Τρέξε** το ίδιο. Αναμένεται: PASS.
- [x] **Step 5: Commit** `feat(auth): end the server session on logout and explain idle sign-outs`

### Task 6: μετρητής αδράνειας, διάλογος και συγχρονισμός καρτελών

**Files:**
- Create: `frontend/src/hooks/useIdleSession.ts`, `frontend/src/components/app/IdleSessionGuard.tsx`
- Modify: `frontend/src/layouts/RoleShell.tsx` (το `IdleSessionGuard` όταν υπάρχει `session`), `frontend/src/i18n/el.ts`
- Test: `frontend/src/hooks/__tests__/useIdleSession.test.ts`, `frontend/src/components/app/__tests__/IdleSessionGuard.test.tsx`

**Interfaces:**
- Consumes: Task 5.
- Produces: `useIdleSession(): { warning: boolean; secondsLeft: number; stay: () => Promise<void>; signOut: () => void }`.

Κείμενα (`el.session`):

```ts
session: {
  warningTitle: 'Η σύνδεσή σου πρόκειται να λήξει',
  warningBody: 'Δεν υπάρχει δραστηριότητα εδώ και λίγη ώρα. Για την ασφάλεια του λογαριασμού σου θα αποσυνδεθείς σε:',
  stay: 'Παραμονή στη σύνδεση',
  signOut: 'Αποσύνδεση',
},
```

- [x] **Step 1: Γράψε τα tests** (fake timers, mock του `@/api/session`, `getSessionStatus` → `{1800, 1800}`).
  - `warnsTwoMinutesBeforeTheDeadline`: στα 27:59 `warning = false`, στα 28:00 `true` με `secondsLeft = 120`, στα 28:30 `secondsLeft = 90`.
  - `reportsActivityAtMostOncePerMinute`: 50 `pointermove` μέσα σε 59 δευτ. → μία κλήση `reportActivity`. Ένα `keydown` στα 61 δευτ. → δεύτερη κλήση. Η απάντηση μεταθέτει το deadline, άρα στα 28' δεν ανοίγει προειδοποίηση.
  - `ignoresActivityWhileWarning`: με ανοιχτή προειδοποίηση, ένα `keydown` δεν καλεί `reportActivity`. Το `stay()` την καλεί και κλείνει την προειδοποίηση.
  - `asksTheServerBeforeSigningOut`: στο deadline καλείται `getSessionStatus`. Αν επιστρέψει `{1800, 600}`, η προειδοποίηση κλείνει και δεν γίνεται μετάβαση.
  - `followsAnotherTab`: event `storage` με νεότερο `ergohub.session.deadline` κλείνει την προειδοποίηση. Event με `key = 'token'` και `newValue = null` → μετάβαση στο `/login`.
  - `checksAtOnceAfterSleep`: κενό 10 λεπτών ανάμεσα σε δύο ticks (`vi.setSystemTime`) → άμεση κλήση `getSessionStatus`.
  - `IdleSessionGuard`: ο διάλογος έχει `role="alertdialog"`, τίτλο και περιγραφή, εστίαση στο «Παραμονή στη σύνδεση», στοιχείο `role="timer"` με `2:00`. Το «Αποσύνδεση» καλεί το `logout`.
- [x] **Step 2: Τρέξε** `npx vitest run src/hooks/__tests__/useIdleSession.test.ts src/components/app/__tests__/IdleSessionGuard.test.tsx`. Αναμένεται: FAIL.
- [x] **Step 3: Υλοποίησε** με τους χρόνους και τα κλειδιά των Αποφάσεων. Tick κάθε 1 δευτ. Events: `keydown`, `pointerdown`, `pointermove`, `wheel`, `touchstart`, `scroll` στο `window`, με `capture` και `passive`. Μετά από αποτυχία δικτύου στον έλεγχο, ο επόμενος γίνεται μετά από 10 δευτ. Το `setIdleTimeout` καλείται με κάθε `SessionStatus`.
- [x] **Step 4: Τρέξε** το ίδιο, και μετά `npx vitest run src/layouts`. Αναμένεται: PASS.
- [x] **Step 5: Commit** `feat(auth): warn before an idle sign-out and share activity across tabs`

### Task 7: E2E

**Files:**
- Create: `frontend/e2e/flows/session.spec.ts`
- Modify: `docker/docker-compose.yml` (backend: `APP_SESSION_IDLE_TIMEOUT: ${APP_SESSION_IDLE_TIMEOUT:-PT30M}`)

- [x] **Step 1: Γράψε το spec.**
  - `logoutRevokesTheTokenOnTheServer` (τρέχει πάντα): σύνδεση με `signedIn`, κλικ στο «Αποσύνδεση», URL `/login`, και το παλιό token στο `GET /api/session` → `401`.
  - `idleSessionEndsEvenWhileThePagePolls`: με `test.skip` όταν το `GET /api/session` δίνει `idleTimeoutSeconds > 120`. Με `PT1M`: σύνδεση, καμία κίνηση. Ο διάλογος εμφανίζεται, το «Παραμονή στη σύνδεση» τον κλείνει. Ξανά χωρίς κίνηση: URL `/login?idle=1`, το μήνυμα «… για 1 λεπτό.», και το παλιό token → `401 SESSION_IDLE`, παρότι στο μεταξύ η σελίδα έκανε αιτήματα ειδοποιήσεων.
- [x] **Step 2: Τρέξε** τα δύο σενάρια στο Task 9 (χρειάζονται το νέο backend στο :3010).
- [x] **Step 3: Commit** `test(e2e): cover logout revocation and the idle sign-out`

### Task 8: βοηθός, `ergohub-mcp` και scripts

- [x] **Step 1:** `assistant/app/auth.py`: το `caller_from_jwt` διαβάζει μόνο `sub`, `role` και `exp`. Επιβεβαίωση ότι το νέο claim δεν το επηρεάζει: `cd assistant && python -m pytest -q tests/test_auth*.py` (ή όποιο αρχείο καλύπτει το `auth.py`).
- [x] **Step 2:** `../ergohub-mcp/src/ergohub_mcp/client.py`: με όνομα και κωδικό, ένα `401` φέρνει ένα νέο login. Επιβεβαίωση με το test του re-login στο `../ergohub-mcp` (χωρίς αλλαγή κώδικα).
- [x] **Step 3:** `scripts/dev/seed_demo*.py` και `frontend/e2e/support/*`: κάνουν login και δουλεύουν αμέσως. Κανένα δεν κρατά token αδρανές πάνω από 30 λεπτά. Αν κάποιο το κάνει, ζητά νέο token πριν από τη χρήση.
- [x] **Step 4:** Αλλαγή κώδικα μόνο αν βρεθεί πρόβλημα, σε δικό της commit.

### Task 9: κλείσιμο φάσης

- [x] `./mvnw verify`, ολόκληρο. Αναμένεται: BUILD SUCCESS.
- [x] `cd frontend && npx vitest run && npx tsc --noEmit && npx eslint .`
- [x] `pg_dump`: `mkdir -p ../ergohub-backups && docker exec ergohub-postgres-1 pg_dump -U freelancer_user freelancer_db > ../ergohub-backups/pre-auth-sessions-$(date +%F-%H%M).sql`, και έλεγχος ότι το αρχείο δεν είναι κενό.
- [x] Rebuild του :3010 από όλο το working tree (`build backend frontend`, μετά `up -d --no-deps backend frontend`). Στα logs του backend: `Migrating schema "public" to version "15 - auth sessions"`.
- [x] Πλήθος χρηστών πριν και μετά ίδιο. Login του `admin` και ενός υπάρχοντος χρήστη από το UI στο :3010.
- [x] Playwright `flows` στο :3010 με `E2E_ADMIN_USER`/`E2E_ADMIN_PASS`, και `keyboard` ως δείγμα των mocked specs.
- [x] (παραλείφθηκε με απόφαση του owner· η περίπτωση καλύπτεται από το `SessionIT.pollingDoesNotKeepAnIdleSessionAlive`) Προσωρινά `APP_SESSION_IDLE_TIMEOUT=PT1M` στο backend του :3010, το `session.spec.ts`, και επιστροφή στην προεπιλογή με νέο `up -d --no-deps backend`.
- [x] Tick στη Φάση 1 του roadmap και σε αυτό το πλάνο, commit `docs(auth): close phase 1 of the sign-in roadmap`.
- [x] Prompt για τη Φάση 2 σε νέο session.
