# Φάση B1: βασικό URL και ελληνικά emails, πλάνο υλοποίησης

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans, στην ίδια συνεδρία, χωρίς subagents. Τα βήματα παρακολουθούνται με τα κουτάκια (`- [ ]`).

**Goal:** Ο αποστολέας και οι σύνδεσμοι των emails ρυθμίζονται από το environment, και τα emails φεύγουν στα ελληνικά, σε UTF-8, με το όνομα ErgoHub.

**Architecture:** Ένα νέο `MailSettings` διαβάζει και ελέγχει το βασικό URL και τον αποστολέα κατά την εκκίνηση. Τα κείμενα μεταφέρονται στο `EmailTemplates`. Τα δύο χειροποίητα beans του `JavaMailSender` αφαιρούνται, ώστε το Spring Boot να ρυθμίζει τον sender από τα `spring.mail.*`.

**Tech Stack:** Java 21, Spring Boot 3.4.1 (`spring-boot-starter-mail`), JUnit 5, Mockito, MailHog.

**Spec:** [2026-11-28-audit-closure.md](2026-11-28-audit-closure.md), Φάση B1.

## Global Constraints

- Μόνο στο branch `redesign`. Πριν από κάθε commit τρέχει `git branch --show-current`.
- Ένα commit ανά λογική αλλαγή, Conventional Commits στα αγγλικά με σώμα, κανένα AI attribution, κανένα push χωρίς έγκριση.
- Στο `git add` μπαίνουν μόνο τα αρχεία του task. Τα untracked (`.claude/`, `scripts/dev/seed_demo.py` κ.λπ.) μένουν εκτός.
- Καμία νέα εξάρτηση. Κανένα πραγματικό secret σε αρχείο του repo.
- Κείμενα emails στα ελληνικά, σε ενικό όπως το UI. Κώδικας και σχόλια στα αγγλικά.
- Νέες μεταβλητές: `APP_BASE_URL` (προεπιλογή `http://localhost:3000`) και `APP_MAIL_FROM` (προεπιλογή `ErgoHub <no-reply@ergohub.local>`).
- Κριτήριο αποδοχής: «Το email έγκρισης φτάνει στο MailHog στα ελληνικά, με σωστούς χαρακτήρες και συνδέσμους από τη ρύθμιση.»

## Review Focus

1. `APP_BASE_URL` με τελική κάθετο ή με υποδιαδρομή: μία κάθετος στον σύνδεσμο και η υποδιαδρομή διατηρείται (task 1).
2. Κενή ή άκυρη τιμή (`APP_BASE_URL=""` σε ένα ConfigMap, `localhost:3000` χωρίς scheme, άκυρος αποστολέας): η εκκίνηση αποτυγχάνει με μήνυμα που ονομάζει τη μεταβλητή (task 1).
3. SMTP εκτός λειτουργίας: η έγκριση του λογαριασμού πετυχαίνει και το email καταγράφεται ως αποτυχημένο (task 3).
4. Deployment που δίνει μόνο τα παλιά `MAIL_USERNAME`/`MAIL_PASSWORD`: συνεχίζουν να χρησιμοποιούνται (task 3).
5. Ελληνικοί χαρακτήρες μέσα σε container: φτάνουν αναλλοίωτοι (task 3 και ζωντανός έλεγχος στο task 5).

## Τι διαπιστώθηκε πριν από το πλάνο

- Ο αποστολέας `noreply@freelanceplatform.com` είναι γραμμένος τρεις φορές στο `EmailService`. Ο σύνδεσμος επαναφοράς δείχνει στο `http://localhost:3000`.
- Το bean του `BackendApplication` για profile εκτός `dev` γράφει στον κώδικα `smtp.gmail.com:587` και `mail.debug=true`. Αγνοεί όλα τα `spring.mail.*`.
- Το ίδιο bean απαιτεί `MAIL_USERNAME` και `MAIL_PASSWORD`. Κανένα αρχείο στο `kubernetes/` δεν τα ορίζει, άρα με profile `prod` η εφαρμογή δεν θα ξεκινούσε. Το task 3 το διορθώνει.
- Τα API tests χρησιμοποιούν σήμερα το ίδιο bean, επομένως όσα εγκρίνουν λογαριασμό προσπαθούν να συνδεθούν στο Gmail.
- Η `sendPasswordResetEmail` και η `sendSimpleEmail` καλούνται μόνο από tests.

## Εκτός πεδίου

- Η αποθήκευση του συνδέσμου επαναφοράς στον πίνακα των emails αλλάζει στη B2.
- Τα CORS origins στο `SecurityConfig` μένουν γραμμένα στον κώδικα. Το `CORS_ALLOWED_ORIGINS` του ConfigMap δεν διαβάζεται από πουθενά.
- Το `SPRING_MAIL_PASSWORD` στο Kubernetes διαβάζεται από ConfigMap αντί για Secret.

---

### Task 1: ρυθμίσεις βασικού URL και αποστολέα

**Files:**
- Create: `src/main/java/dit/hua/gr/backend/config/MailSettings.java`
- Modify: `src/main/java/dit/hua/gr/backend/service/EmailService.java`, `src/main/resources/application.properties`
- Test: `src/test/java/dit/hua/gr/backend/config/MailSettingsTest.java`, `src/test/java/dit/hua/gr/backend/service/EmailServiceTest.java`

**Interfaces:**
- Produces: `@Component MailSettings(@Value("${app.base-url}") String baseUrl, @Value("${app.mail.from}") String from)` με `String from()` και `String link(String path)`. Το `path` αρχίζει με `/`.
- Produces: `EmailService(JavaMailSender, MailRepository, MailSettings)`.

- [x] **Step 1: Γράψε τα tests**

```java
class MailSettingsTest {
    private static final String FROM = "ErgoHub <no-reply@mail.test>";

    @ParameterizedTest
    @CsvSource({
        "http://localhost:3010,      http://localhost:3010/login",
        "http://localhost:3010/,     http://localhost:3010/login",
        "https://x.test/ergohub//,   https://x.test/ergohub/login",
        "'  https://x.test  ',       https://x.test/login"
    })
    void linkJoinsBaseAndPath(String base, String expected) {
        assertEquals(expected, new MailSettings(base, FROM).link("/login"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   ", "localhost:3000", "ftp://x.test", "https://x.test?a=1", "https://x.test#top", "http://"})
    void rejectsInvalidBaseUrl(String base) {
        var ex = assertThrows(IllegalStateException.class, () -> new MailSettings(base, FROM));
        assertTrue(ex.getMessage().contains("APP_BASE_URL"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "ErgoHub", "no-reply@", "a@x.test, b@x.test"})
    void rejectsInvalidSender(String from) {
        var ex = assertThrows(IllegalStateException.class, () -> new MailSettings("https://x.test", from));
        assertTrue(ex.getMessage().contains("APP_MAIL_FROM"));
    }
}
```

Στο `EmailServiceTest`, το `@InjectMocks` αντικαθίσταται από κατασκευή στο `setUp` με `new MailSettings("http://mail.test/", "ErgoHub <no-reply@mail.test>")`. Στα tests των `sendVerificationEmail`, `sendPasswordResetEmail` και `sendSimpleEmail` προστίθεται `assertEquals("ErgoHub <no-reply@mail.test>", capturedMessage.getFrom())`.

- [x] **Step 2:** `./mvnw -q test -Dtest='MailSettingsTest,EmailServiceTest'`. Expected: αποτυχία μεταγλώττισης, δεν υπάρχει `MailSettings`.

- [x] **Step 3: Υλοποίηση**

Το URL ελέγχεται με `java.net.URI` (scheme `http` ή `https`, host, χωρίς query και fragment) και κόβονται οι τελικές κάθετοι. Ο αποστολέας ελέγχεται με `new InternetAddress(from, true)`. Το `EmailService` χρησιμοποιεί `settings.from()` και στα τρία σημεία, και `settings.link("/reset-password?token=...")` με το token περασμένο από `URLEncoder` (UTF-8).

Στο `application.properties`:

```properties
app.base-url=${APP_BASE_URL:http://localhost:3000}
app.mail.from=${APP_MAIL_FROM:ErgoHub <no-reply@ergohub.local>}
```

- [x] **Step 4:** Η εντολή του Step 2. Expected: PASS.

- [x] **Step 5: Commit** `feat(mail): read the public base URL and sender from the environment`

### Task 2: ελληνικά κείμενα

**Files:**
- Create: `src/main/java/dit/hua/gr/backend/service/EmailTemplates.java`
- Modify: `src/main/java/dit/hua/gr/backend/service/EmailService.java`
- Test: `src/test/java/dit/hua/gr/backend/service/EmailServiceTest.java`

**Interfaces:**
- Consumes: `MailSettings.link(String)`.
- Produces: package-private `record Email(String subject, String body)` και `static Email verification(String username, String loginUrl)`, `static Email passwordReset(String username, String resetUrl)` στο `EmailTemplates`.

- [x] **Step 1: Άλλαξε τα tests**

| Test | Subject | Το κείμενο (μήνυμα και αποθηκευμένο `Mail`) περιέχει |
|---|---|---|
| verification | `Ο λογαριασμός σου στο ErgoHub εγκρίθηκε` | `Γεια σου, testuser!`, `ενέκρινε τον λογαριασμό σου`, `http://mail.test/login` |
| password reset | `Επαναφορά κωδικού στο ErgoHub` | `Γεια σου, testuser!`, `30 λεπτά`, `http://mail.test/reset-password?token=test-reset-token` |

Τα tests αποτυχίας περιμένουν τα ίδια ελληνικά θέματα. Νέο test `resetTokenIsUrlEncoded`: με token `a+b/c=` το κείμενο περιέχει `?token=a%2Bb%2Fc%3D`.

- [x] **Step 2:** `./mvnw -q test -Dtest=EmailServiceTest`. Expected: FAIL στα θέματα.

- [x] **Step 3: Υλοποίηση** με text blocks και ακριβώς αυτά τα κείμενα:

```text
Γεια σου, {username}!

Ο διαχειριστής ενέκρινε τον λογαριασμό σου στο ErgoHub. Μπορείς πλέον να συνδεθείς από εδώ:

{loginUrl}

Η ομάδα του ErgoHub
```

```text
Γεια σου, {username}!

Λάβαμε αίτημα επαναφοράς του κωδικού σου στο ErgoHub. Για να ορίσεις νέο κωδικό, άνοιξε τον παρακάτω σύνδεσμο:

{resetUrl}

Ο σύνδεσμος ισχύει για 30 λεπτά. Αν δεν έκανες εσύ το αίτημα, αγνόησε αυτό το μήνυμα. Ο κωδικός σου δεν αλλάζει.

Η ομάδα του ErgoHub
```

- [x] **Step 4:** Η εντολή του Step 2. Expected: PASS.

- [x] **Step 5: Commit** `feat(mail): write account emails in Greek under the ErgoHub name`

### Task 3: ρύθμιση του mail sender από τα properties

**Files:**
- Modify: `src/main/java/dit/hua/gr/backend/BackendApplication.java` (αφαίρεση των δύο beans και των imports τους), `src/main/resources/application.properties`, `src/main/resources/application-test.properties`
- Test: `src/test/java/dit/hua/gr/backend/api/MailConfigIT.java`

**Interfaces:**
- Consumes: `ApiTestBase` (`createUser`, `tokenFor`, `bearer`, `mvc`), `MailRepository`, `PUT /api/user/{username}/verify` με `{"verified":true,"reason":"ok"}`.

- [x] **Step 1: Γράψε το `MailConfigIT`** με `@TestPropertySource(properties = {"MAIL_USERNAME=legacy@example.test", "MAIL_PASSWORD=legacy-test-value"})`

| Test | Assertions |
|---|---|
| `senderComesFromTheProperties` | το bean είναι `JavaMailSenderImpl`· host `localhost`, port `1`· `getDefaultEncoding()` = `UTF-8`· `mail.debug` = `false`· `mail.smtp.connectiontimeout`, `mail.smtp.timeout`, `mail.smtp.writetimeout` = `5000` |
| `legacyCredentialVariablesStillApply` | `getUsername()` = `legacy@example.test`, `getPassword()` = `legacy-test-value` |
| `approvalSucceedsWhenSmtpIsDown` | η έγκριση από admin δίνει 200, ο χρήστης είναι verified, υπάρχει ένα `Mail` προς αυτόν με `isSent()` = false |

- [x] **Step 2:** `./mvnw -q test -Dtest=MailConfigIT`. Expected: FAIL στο `senderComesFromTheProperties` (host `smtp.gmail.com`).

- [x] **Step 3: Υλοποίηση**

Στο `application.properties` φεύγουν τα `app.mail.username` και `app.mail.password`. Τα credentials γίνονται:

```properties
spring.mail.username=${SPRING_MAIL_USERNAME:${MAIL_USERNAME:}}
spring.mail.password=${SPRING_MAIL_PASSWORD:${MAIL_PASSWORD:}}
spring.mail.default-encoding=UTF-8
spring.mail.properties.mail.debug=false
spring.mail.properties.mail.smtp.connectiontimeout=5000
spring.mail.properties.mail.smtp.timeout=5000
spring.mail.properties.mail.smtp.writetimeout=5000
```

Τα host και port γίνονται `${SPRING_MAIL_HOST:smtp.gmail.com}` και `${SPRING_MAIL_PORT:587}`. Το `application-dev.properties` δεν αλλάζει: κρατά `mail.debug=true`. Στο `application-test.properties` φεύγουν τα `app.mail.*` και μπαίνουν `spring.mail.host=localhost`, `spring.mail.port=1`.

Τα timeouts δεν ζητούνται από το spec. Μπαίνουν επειδή η αποστολή γίνεται μέσα στο request της έγκρισης και το JavaMail περιμένει χωρίς όριο.

- [x] **Step 4:** `./mvnw -q test -Dtest='MailConfigIT,AdminUserIT,LifecycleNotificationIT'`. Expected: PASS.

- [x] **Step 5: Commit** `fix(mail): configure the sender from spring.mail and keep debug to dev`

### Task 4: τιμές ανά περιβάλλον και τεκμηρίωση

**Files:**
- Modify: `docker/docker-compose.yml`, `kubernetes/configmap.yml`, `kubernetes/backend-deployment.yml`, `kubernetes/backend-deployment-azure.yml`, `ansible/deploy-k8s-full.yml`, `README.md`
- Modify (εκτός repo, χωρίς commit): `../ergohub-local.yml`

- [x] **Step 1: Πρόσθεσε τις δύο μεταβλητές**

| Αρχείο | `APP_BASE_URL` | `APP_MAIL_FROM` |
|---|---|---|
| `docker-compose.yml`, backend | `${APP_BASE_URL:-http://localhost:3000}` | `${APP_MAIL_FROM:-ErgoHub <no-reply@ergohub.local>}` |
| `configmap.yml` | `https://ergohub.duckdns.org` | `ErgoHub <no-reply@ergohub.local>` |
| δύο deployments | `configMapKeyRef` προς `freelance-config` | το ίδιο |
| `deploy-k8s-full.yml` | `"{{ app_base_url \| default('http://localhost:3000') }}"` | `"{{ app_mail_from \| default('ErgoHub <no-reply@ergohub.local>') }}"` |
| `../ergohub-local.yml`, backend `environment` | `http://localhost:3010` | κληρονομείται |

- [x] **Step 2:** Στον πίνακα μεταβλητών του `README.md` μπαίνουν γραμμές για `APP_BASE_URL` (δημόσια διεύθυνση του frontend για τους συνδέσμους των emails) και `APP_MAIL_FROM` (αποστολέας· ο Gmail τον αντικαθιστά με τον συνδεδεμένο λογαριασμό, αν δεν έχει δηλωθεί ως alias).

- [x] **Step 3:** `docker compose -p ergohub -f docker/docker-compose.yml -f ../ergohub-local.yml --env-file ../ergohub-local.env config | grep -E 'APP_(BASE_URL|MAIL_FROM)'`. Expected: `http://localhost:3010` και ο προεπιλεγμένος αποστολέας.

Run: `python3 -c "import yaml,sys;[list(yaml.safe_load_all(open(f))) for f in sys.argv[1:]]" kubernetes/configmap.yml kubernetes/backend-deployment.yml kubernetes/backend-deployment-azure.yml ansible/deploy-k8s-full.yml`. Expected: καμία έξοδος.

- [x] **Step 4: Commit** `chore(deploy): set the mail base URL and sender per environment`

### Task 5: επαλήθευση και κλείσιμο

**Files:**
- Modify: `docs/audit/2026-11-audit.md` (γραμμή «Ελληνικά emails και ρυθμιζόμενο βασικό URL»), `docs/superpowers/plans/2026-11-28-audit-closure.md` (B1), αυτό το πλάνο

- [x] **Step 1:** `./mvnw verify`. Expected: BUILD SUCCESS, 0 failures.
- [x] **Step 2:** `cd frontend && npx vitest run`, μετά `npx playwright test` με τον λογαριασμό admin της τοπικής E2E. Expected: όλα περνούν.
- [x] **Step 3: Ασταθές test.** `npx playwright test responsive.spec.ts --project=responsive-iphone -g "light: CLIENT, long strings /client/messages" --repeat-each=20 --trace=retain-on-failure`. Αναφέρεται πόσες φορές απέτυχε (εδώ και στο Step 2). Αν αποτύχει, κρατιέται το trace και η διόρθωση προτείνεται ως ξεχωριστή εργασία. Δεν προστίθενται retries.
- [x] **Step 4: Rebuild του :3010** για `backend` και `frontend` με `build` και μετά `up -d --no-deps`.
- [x] **Step 5: Ζωντανός έλεγχος.** Ο admin εγκρίνει από το :3010 έναν δοκιμαστικό λογαριασμό που εκκρεμεί. Μετά:

```bash
curl -s 'http://localhost:8032/api/v2/messages?limit=1' | python3 -I -c '
import sys, json, email
from email import policy
m = email.message_from_string(json.load(sys.stdin)["items"][0]["Raw"]["Data"], policy=policy.default)
print(m["From"]); print(m["Subject"]); print(m.get_content_charset()); print(m.get_content())'
```

Expected: `ErgoHub <no-reply@ergohub.local>`, το ελληνικό θέμα, `utf-8`, ελληνικό κείμενο και ο σύνδεσμος `http://localhost:3010/login`.

- [x] **Step 6:** Ενημέρωσε το audit σε ✓ με αναφορά στα `MailSettingsTest`, `EmailServiceTest`, `MailConfigIT`, και τσέκαρε τη B1 στο roadmap και σε αυτό το πλάνο.
- [x] **Step 7: Commit** `docs(audit): close the Greek email and base URL item`
