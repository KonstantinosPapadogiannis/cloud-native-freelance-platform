# Σχέδια από το security audit της 18-12-2026 (δεν υλοποιούνται χωρίς έγκριση)

Προέλευση: ανοιχτά items A και B του `docs/superpowers/reports/2026-12-18-security-audit-full.md`. Και τα δύο θέλουν ρητό GO από τον owner πριν γραφτεί κώδικας. Κανόνες εκτέλεσης: branch `redesign` (το A σε δικό του branch), test πρώτα κόκκινο, ένα commit ανά αλλαγή, χωρίς push και χωρίς AI attribution.

---

## Α. Μετάβαση σε Spring Boot 4 (Spring Framework 7)

> **Υλοποιήθηκε στο branch `boot4` 18-12** (commits `9dc78a2`, `52b3085`, `633bc25`, `58bf16c`) και μπήκε στη `redesign` με fast-forward το ίδιο βράδυ, χωρίς push. Αποκλίσεις και ευρήματα:
> - **Boot 4.1.4 αντί για 4.0.x** (Spring Framework 7.0.12, Security 7.1.4, Hibernate 7.4.18, Flyway 12.4.0, Tomcat 11). Το 4.0 βγήκε 20-11-2025 και το παράθυρο OSS υποστήριξής του κλείνει τώρα· το 4.1 δίνει περισσότερο χρόνο χωρίς επιπλέον κόστος μετάβασης.
> - **Jackson 2 μένει** (`spring-boot-jackson2`, `spring.http.converters.preferred-json-mapper=jackson2`). Μόνο ο `OAuthClient` πήγε σε Jackson 3, γιατί χτίζει δικό του `RestClient` χωρίς τον ρυθμισμένο converter. Το test helper των passkeys κρατά το Jackson 2 CBOR ως test dependency, γιατί το webauthn4j 0.31 πέρασε σε Jackson 3. Η πλήρης μεταφορά (53 αρχεία) είναι ξεχωριστό, προαιρετικό βήμα.
> - **Hibernate 7.4:** `refresh(entity, PESSIMISTIC_WRITE)` ρίχνει NullPointerException, και το `lock()` + `refresh()` σπάει το race accept/reject με optimistic-lock σφάλμα. Το `RowLocks` κλειδώνει πλέον με query στο id και μετά κάνει `refresh`.
> - **Έλεγχοι:** 1778 tests πράσινα (baseline στο 3.5.16 ίδιος αριθμός), `PermissionMatrixIT` 101/101. OSV πάνω στα 133 runtime artifacts: καμία εγγραφή. Fresh βάση και restore του dump του :3020 (33 χρήστες, V34): Flyway validate χωρίς αλλαγή checksum. Image `ergohub-boot4/backend:633bc25` τρέχει ως `uid=10001`· σε αντίγραφο (όχι το :3020) τα public JSON (`stats`, `projects`, `policies`) είναι πανομοιότυπα με του Boot 3, και login, JWT, 429 του throttle και passkey options δουλεύουν.
> - **E2E και deploy (18-12):** πλήρης Playwright suite σε αντίγραφο στοίβας (:3030, με το dump του :3020): 1825 πέρασαν, 64 παραλείφθηκαν σκόπιμα (flags για fake OAuth, assistant και idle timeout, και φραγές μέσα στο `responsive.spec`) και 3 αποτυχίες. Η `chat-p1` θέλει στο backend `APP_CHAT_UNREAD_EMAIL_DELAY=PT5S` και cron ανά 5 δευτερόλεπτα· με αυτά πέρασε. Τα δύο `responsive-320 › /client/applications` (light και dark) αποτυγχάνουν πανομοιότυπα και στο Boot 3.5 (`sec-491d72b`) με τη σειρά `cv.spec` → `public.spec` → 320px: ο κοινός freelancer μετονομάζεται σε «E2E … Επισκέψιμος» και στα 320px η λέξη σπάει σε δύο γραμμές στις αιτήσεις του πελάτη. Είναι υπάρχον θέμα διάταξης του frontend, όχι του Boot 4, και μένει ανοιχτό. Το :3020 τρέχει από τις 14:56 (Athens) backend `boot4-58bf16c` και frontend `sec2-053c50e`, χωρίς migration (V34) και με `APP_LOGIN_ACCOUNT_FREE_FAILURES=200`. Οι 11 σταθερές JSON απαντήσεις (public και admin) βγήκαν ίδιες byte προς byte πριν και μετά. Rollback: `override.yml.bak-sec-491d72b` και, μόνο αν τα δεδομένα δείχνουν λάθος, το dump `seed-copy-before-boot4-restart-20261218-1455`.

### Γιατί
Μετά τη μετάβαση 3.4.1 → 3.5.16 το OSV αναφέρει ακόμα τα spring-web και spring-webmvc 6.2.19 (GHSA-j9f9-w8pj-32f8 και pc63, το ένα critical). Υπάρχει και τρίτο, το GHSA-549f-4rpc-3rw9 (XSS μέσω `EscapedErrors`). Η δωρεάν διόρθωση είναι στο Spring Framework 7.0.9 (τα 7.0.0 έως 7.0.8 είναι επίσης ευάλωτα), άρα το Boot 4 πρέπει να φέρνει 7.0.9 ή νεότερο· το 6.2.20 δίνεται μόνο με enterprise support. **Έλεγχος έκθεσης 18-12:** κανένα από τα τρία δεν φτάνει τα endpoints μας, γιατί δεν υπάρχει view layer (ούτε template starter, `ViewResolver`, `XsltView`), ούτε SSE, και το `GlobalExceptionHandler` γυρίζει JSON `problem+json`, όχι HTML που αποδίδεται από view. Άρα η μετάβαση είναι υγιεινή και όχι επείγουσα.

### Τι αλλάζει (από το επίσημο [migration guide](https://github.com/spring-projects/spring-boot/wiki/Spring-Boot-4.0-Migration-Guide); κάθε σημείο ελέγχεται στο guide πριν το πειράξουμε)
| Περιοχή | Τι έχει το project | Κίνδυνος |
|---|---|---|
| Starters | `spring-boot-starter-web`, `-websocket`, `-validation`, `-security`, `-data-jpa`, `-mail`, `-test`, `flyway-core` | Το Boot 4 σπάει τα modules. Τα νέα starters (π.χ. για Flyway) πρέπει να μπουν ρητά, αλλιώς το Flyway δεν τρέχει σιωπηλά. Τα «classic» starters δίνουν προσωρινή διέξοδο, αλλά είναι deprecated |
| Jackson 3 | 53 αρχεία με `com.fasterxml.jackson`, και το `jjwt-jackson` | Τα packages γίνονται `tools.jackson` (τα annotations μένουν `com.fasterxml.jackson.annotation`). Τα defaults αλλάζουν, άρα αλλάζει ίσως το JSON που βλέπει το frontend και το MCP. Δρόμος: πρώτα Jackson 2 compat, μετά μετάβαση |
| Spring Security 7 | Passkeys με `org.springframework.security.web.webauthn.*` (8 αρχεία), `PasskeyService` | Το WebAuthn μεταφέρεται σε ξεχωριστό artifact `spring-security-webauthn`· πιθανές αλλαγές σε packages και σε `WebAuthnRelyingPartyOperations` |
| Hibernate 7 | JPQL queries, `users.lockById` (pessimistic lock), V27 Java migration | Αλλαγές σε HQL και σε dialect |
| Flyway | V1-V34 με Java migration V27 | Ο έλεγχος είναι ότι το schema βγαίνει ίδιο σε κενή βάση και ότι τα checksums της :3020 μένουν αναλλοίωτα |
| Τρίτα | `minio`, `okhttp-jvm`, `webauthn4j-core`, `jjwt`, `icu4j`, Testcontainers | Συμβατότητα με τα νέα BOM· οι pinned εκδόσεις του pom (bcprov, snappy, guava) ξαναελέγχονται, μερικές θα είναι πια περιττές |

### Βήματα
1. **Branch `boot4` από `redesign`.** Η `redesign` δεν αγγίζεται μέχρι να περάσουν όλα.
2. **Baseline.** Το 3.5.16 ήδη πράσινο: 1748 tests, `PermissionMatrixIT` 101/101, OSV scan, snapshot των JSON απαντήσεων των βασικών endpoints (curl σε κενή βάση με seed) για σύγκριση αργότερα.
3. **Καθάρισμα deprecations στο 3.5** (compiler warnings), σε δικά τους commits. Αυτό μειώνει το άλμα.
4. **Parent 4.0.x + νέα starters, Jackson 2 compat.** Στόχος: compile και boot, χωρίς αλλαγή συμπεριφοράς.
5. **Πράσινη suite**, ξεκινώντας από auth, passkeys, WebSocket, chat και permission matrix. Κάθε αποτυχία γίνεται ξεχωριστό commit με λόγο.
6. **Jackson 3** (προαιρετικά σε δεύτερη φάση, αν η compat δουλεύει): ένα commit ανά package-ομάδα, με το snapshot των JSON να μένει ίδιο.
7. **Ολοκληρωμένη επαλήθευση:** πλήρης suite, OSV (πρέπει να φύγουν τα spring-web/webmvc advisories), νέα βάση + restore του dump της :3020 με Flyway validate, E2E σε αντίγραφο στοίβας (:3020 δεν αγγίζεται πριν το GO), συναρμολόγηση image, έλεγχος ότι τρέχει ως `uid=10001`.
8. **Merge στη `redesign` μόνο με έγκριση**, μετά rebuild της :3020 με backup και rollback όπως στα προηγούμενα deploys.

### Όρια και εκτίμηση
- 2 έως 4 εργάσιμες, με μεγαλύτερο ρίσκο το Jackson 3 και το WebAuthn. Αν το WebAuthn API σπάσει ουσιαστικά, εναλλακτική είναι να μείνουμε προσωρινά με Boot 3.5 και να τεκμηριώσουμε τα δύο advisories ως αποδεκτό ρίσκο (απαιτεί έλεγχο αν το συγκεκριμένο advisory αγγίζει τα endpoints μας).
- Πριν ξεκινήσει: διαβάζουμε τα 2 advisories για να δούμε αν η εφαρμογή είναι πράγματι εκτεθειμένη, ώστε να ξέρουμε πόσο επείγει.
- Δεν γίνεται μαζί με νέα features. Ένα branch, ένα σκοπός.

---

## Β. Throttle ανά λογαριασμό στο login

> **Υλοποιήθηκε 18-12** (commits `e1cada6`, `9044f85`, `3fdb058`, `55d8732`). Αποκλίσεις από το σχέδιο: το κλειδί είναι το όνομα χρήστη ακριβώς όπως στάλθηκε (το login δεν κανονικοποιεί και η βάση συγκρίνει με διάκριση πεζών-κεφαλαίων), και η ολοκλήρωση reset password καθαρίζει την αναμονή. Το μήνυμα 429 του Login ελέγχθηκε 18-12 με πραγματικό browser σε αντίγραφο με το default όριο (η 7η προσπάθεια δίνει 429 με `Retry-After: 30` και το ελληνικό μήνυμα αναμονής). Το :3020 τρέχει με όριο 200, άρα εκεί το μήνυμα δεν εμφανίζεται.

### Τι υπάρχει
`AuthenticationController.Login` περιορίζει τις αποτυχίες ανά διεύθυνση IP (`loginLimiter`, 20 ανά 10 λεπτά, in-memory, ανά replica). Μετά το fix του nginx (`f3db5f3`) η IP δεν πλαστογραφείται πια από τον client. Δεν υπάρχει όριο ανά λογαριασμό: ένα password spray από πολλές IP προς έναν λογαριασμό δεν επιβραδύνεται.

### Γιατί όχι σκληρό lockout
Ένα lockout μετά από N αποτυχίες επιτρέπει σε οποιονδήποτε να κλειδώσει έξω το θύμα (denial of service με το όνομα χρήστη). Άρα: μαλακό όριο με προοδευτική καθυστέρηση.

### Σχεδιασμός
- **Κλειδί:** το όνομα χρήστη κανονικοποιημένο (ίδια κανονικοποίηση με το login: lowercase, trim). Μετράει και για ονόματα που δεν υπάρχουν, ώστε η απάντηση να είναι ίδια για υπαρκτό και ανύπαρκτο λογαριασμό (κανόνας no account enumeration).
- **Κανόνας:** οι πρώτες 5 αποτυχίες σε 15 λεπτά δεν καθυστερούν. Από την 6η και μετά οι επόμενες προσπάθειες απαντούν `429` με `Retry-After` που διπλασιάζεται (30s, 1m, 2m, 4m ... έως 15m). Μια επιτυχημένη σύνδεση μηδενίζει τον μετρητή.
- **Τι δεν επηρεάζεται:** passkey και OAuth sign-in, που δεν μαντεύονται. Έτσι ένας επιτιθέμενος που επιβραδύνει το password login δεν κλειδώνει τον χρήστη από τους άλλους τρόπους. Το μήνυμα στο UI λέει ρητά ότι υπάρχουν.
- **Σειρά ελέγχων:** πρώτα ανά IP (ήδη), μετά ανά λογαριασμό, πριν από τον έλεγχο του password (όπως σήμερα, για να μην περνούν παράλληλες προσπάθειες). Το `release` ισχύει μόνο για μη-401.
- **Αποθήκευση:** in-memory όπως τα άλλα limiters (όριο: ανά replica, καταγράφεται). Αν γίνουν πολλά replica, πίνακας με Flyway migration, αλλά αυτό είναι δεύτερο βήμα και δεν χρειάζεται σήμερα.
- **Μνήμη:** ο χάρτης κλειδιών κλαδεύεται όπως στο `RequestRateLimiter` (PRUNE_THRESHOLD) και έχει πάνω όριο, ώστε το spray με τυχαία ονόματα να μην φουσκώνει τη μνήμη.
- **Ρυθμίσεις:** `APP_LOGIN_ACCOUNT_FREE_FAILURES` (5), `APP_LOGIN_ACCOUNT_MAX_DELAY` (PT15M). Στη στοίβα seed μπαίνουν ψηλά, όπως τα υπάρχοντα, για να μη χτυπούν τα E2E.

### Βήματα (ένα commit το καθένα, test πρώτα κόκκινο)
1. `AccountLoginThrottle` (service, injectable `Clock`) με unit tests: καμία καθυστέρηση στις πρώτες 5, διπλασιασμός, ανώτατο όριο, μηδενισμός σε επιτυχία, ίδιο αποτέλεσμα για ανύπαρκτο όνομα, κλάδεμα.
2. Σύνδεση στο `AuthenticationController` με IT: 6η αποτυχία από διαφορετικές IP → 429 + `Retry-After`· σωστός κωδικός μέσα στην καθυστέρηση → επίσης 429 (αλλιώς το spray δεν επιβραδύνεται)· passkey login όχι.
3. Μήνυμα στο UI (ελληνικό) για το 429 του login, με τον χρόνο αναμονής, και Playwright έλεγχος.
4. Ενημέρωση README (ενότητα ασφάλειας) και του audit report.

### Όρια και συνηθισμένα λάθη
- Όσο διαρκεί η καθυστέρηση, και ο νόμιμος χρήστης δεν μπορεί να συνδεθεί με password (έως 15 λεπτά). Είναι το τίμημα του μαλακού ορίου· το υπόλοιπο ανοιχτό μονοπάτι είναι το passkey/OAuth ή το reset password.
- Αν ο μετρητής μετράει και τις επιτυχίες ή δεν μηδενίζεται σωστά, ο χρήστης που γράφει λάθος μία φορά την ημέρα θα φτάσει στο όριο. Το test του βήματος 1 το καλύπτει.
- Η καθυστέρηση πρέπει να μετριέται με `Clock`, όχι `Thread.sleep`, για να μη δεσμεύονται threads του Tomcat.

## Κατάσταση στις 18-12-2026 (βράδυ)
Όλα παρακάτω είναι τοπικά commits στο `redesign`, εκτός αν γράφει αλλιώς. Τίποτα δεν έχει γίνει push.

- **Docs:** README και πηγή του manual λένε «Spring Boot 4.1» (`a53759d`). Το PDF `docs/ErgoHub-Manual.pdf` λέει ακόμη 3.4: δεν ξαναχτίστηκε, γιατί χρειάζεται `CONTACT_EMAIL` και ο ιδιοκτήτης το άφησε ως έχει.
- **Spotless:** πέντε αρχεία που ήταν αμορφοποίητα (`8a21020`), μόνο format.
- **320 px:** το `/client/applications` δεν έσπαγε τις λέξεις ενός μακριού ονόματος (`flex-1` με basis 0 δίπλα στο StatusPill). Test πρώτα κόκκινο στο `responsive-320`, fix `basis-48` (`e525478`). Όχι deploy.
- **Restart policy στο :3020:** `docker update --restart unless-stopped` στα 6 containers (ζωντανά, χωρίς restart) και idempotent script `demo-up.sh` στο `../ergohub-seed-stack` (εκτός repo), μαζί με το checklist της Δευτέρας.
- **Worktrees:** αφαιρέθηκαν τα `../Freelance-voice` και `../Freelance-boot4` (καθαρά, τα branches μέσα στο `redesign`, τα branches μένουν). Το `../Freelance-rag` μένει: το διαβάζει το `compose.sh` του :3020.
- **Jackson 3 (branch `jackson3`, worktree `../Freelance-jackson3`):** 5 commits πάνω από το `e525478` (voice, knowledge/policy, chat, security/websocket, τελική αλλαγή). Δεν υπάρχει πια εφαρμογικός κώδικας σε `com.fasterxml` databind· φεύγουν το `spring-boot-jackson2`, το Jackson 2 jsr310 και το `preferred-json-mapper=jackson2`. Backend: 1778 tests, 0 failures (όσα και πριν), spotless καθαρό. Το corpus hash των knowledge αρχείων βγαίνει ίδιο byte-προς-byte (`7ea70966…`, με `SORT_PROPERTIES_ALPHABETICALLY` off), άρα το deploy δεν προκαλεί reindex. Δεν έγινε merge ούτε deploy· χρειάζεται νέο GO. Πριν το merge: οπτικός έλεγχος σε έναν build :3020 αντίγραφο (assistant, passkey, chat), γιατί τα IT δεν πιάνουν ό,τι δεν έχει assertion.
- **Ansible, παλιές τιμές DB/MinIO στο δημόσιο ιστορικό (ευρήματα 9 και Λ):** ΑΝΟΙΧΤΟ. Δεν έχει επιβεβαιωθεί αν κάποιο πραγματικό cluster χρησιμοποίησε ποτέ αυτές τις τιμές. Αν ναι, χρειάζεται rotation (νέοι κωδικοί DB και MinIO, redeploy των secrets, ανάκληση των παλιών). Αν όχι, αρκεί αυτή η σημείωση. Η απόφαση περιμένει τον ιδιοκτήτη.
- **Push:** περιμένει ρητό GO. Στο `../ergohub-mcp` το `399c017` μπλοκάρεται με GH007 (το ιδιωτικό email του συγγραφέα): λύση είτε ρύθμιση GitHub («Block command line pushes that expose my email» off) είτε αλλαγή του email σε αυτό το ένα commit, που ξαναγράφει ιστορικό και θέλει GO.
