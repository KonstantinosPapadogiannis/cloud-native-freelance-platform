# ErgoHub: από τοπικό demo σε production-grade προϊόν

| | |
|---|---|
| Ημερομηνία | 03-12-2026 |
| Branch | `redesign` |
| Ξεκινά | Αφού κλείσουν το [audit](./2026-11-28-audit-closure.md), το chat P1 και οι φάσεις 2–6 του [RAG](./2026-11-29-knowledge-rag-implementation.md) |
| Απορροφά | Τη φάση 7 του RAG plan (deployment and hardening) και το «HTTPS deploy» από το κύμα 1 του next-gen |
| Κατάσταση | Roadmap. Κάθε φάση αποκτά δικό της αναλυτικό πλάνο πριν ξεκινήσει |

## Σκοπός

Να μπορεί το ErgoHub να τρέξει δημόσια, με πραγματικούς χρήστες, χωρίς να εξαρτάται από τον υπολογιστή του owner, και με αποδείξεις για ασφάλεια, αντίγραφα ασφαλείας, παρακολούθηση και νομική συμμόρφωση.

Δημόσια κυκλοφορία γίνεται μόνο με ρητή απόφαση του owner στο τέλος της P6. Μέχρι τότε το ErgoHub μένει τοπικό demo και κάθε αλλαγή δοκιμάζεται σε staging.

## Τι σημαίνει «production-grade» εδώ

Κάθε κριτήριο μετριέται. Αν δεν μετριέται, δεν θεωρείται καλυμμένο.

| Περιοχή | Κριτήριο | Πώς μετριέται |
|---|---|---|
| Διαθεσιμότητα | ≥ 99,5% τον μήνα (περίπου 3,6 ώρες εκτός λειτουργίας) | Uptime monitor από εξωτερικό σημείο |
| Απόδοση API | p95 ≤ 300 ms στα reads, ≤ 800 ms στα writes, με 100 ταυτόχρονους χρήστες | k6 στην P6 |
| Απόδοση σελίδας | LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1 (προφίλ κινητού) | Lighthouse CI |
| Ανάκτηση | RPO ≤ 15 λεπτά, RTO ≤ 2 ώρες | Χρονομετρημένη άσκηση επαναφοράς κάθε τρίμηνο |
| Ασφάλεια | Κανένα secret σε git, images ή logs· HTTPS με HSTS· CSP χωρίς `unsafe-inline` στο `script-src`· κανένα high ή critical εύρημα ανοιχτό πάνω από 7 μέρες· OWASP ASVS 5.0 Level 1 πλήρως και Level 2 για auth και sessions | Scanners στο CI, ASVS checklist, ZAP |
| Παρακολούθηση | Κάθε σφάλμα φτάνει στο error tracking μέσα σε 1 λεπτό· alert όταν πέφτει υπηρεσία ή όταν τα 5xx ξεπερνούν το 2% για 5 λεπτά | Game day στην P4 |
| Παράδοση | CI σε κάθε push· deploy και rollback με μία εντολή, rollback ≤ 5 λεπτά· το ίδιο image σε staging και production | Χρονομέτρηση στην P2 |
| Νομικά | Έγκριση δικηγόρου για όρους, πολιτική απορρήτου και AI disclosure | Γραπτή έγκριση |
| Λειτουργία | Runbook για κάθε alert και ένα game day | `docs/ops/` |

Γιατί 99,5% και όχι 99,9%: το 99,9% αφήνει 43 λεπτά τον μήνα, άρα δεν χωράει ούτε ένα αργό deploy ή μια επανεκκίνηση του VM. Για να το πιάσεις χρειάζεσαι δεύτερο VM, load balancer και replica της βάσης, δηλαδή 2–3 φορές το κόστος. Για ένα marketplace στην αρχή του, το 99,5% είναι ρεαλιστικός στόχος.

## Πού βρισκόμαστε σήμερα

Όλα τα παρακάτω τα επαλήθευσα στον κώδικα στις 03-12-2026.

| Κενό | Απόδειξη | Φάση |
|---|---|---|
| Δεν υπάρχει CI σε cloud | Δεν υπάρχει `.github/workflows/`· τα 6 Jenkinsfiles στο [jenkins/](../../../jenkins/) δεν έχουν ξανατρέξει μετά το redesign | P1 |
| Δεν γίνεται σάρωση για ευπάθειες και secrets | Ούτε CodeQL ούτε Dependabot ούτε gitleaks ούτε Trivy | P1 |
| Spring Boot 3.4.1 | [pom.xml](../../../pom.xml)· η δωρεάν υποστήριξη της γραμμής 3.x έληξε (η 3.5 στις 30-06-2026) | P1 |
| Κανένα security header στο κύριο nginx | [docker/nginx.conf](../../../docker/nginx.conf)· το [kubernetes/nginx-k8s.conf](../../../kubernetes/nginx-k8s.conf) έχει `X-Frame-Options`, `nosniff` και το παρωχημένο `X-XSS-Protection`, όχι όμως CSP ή HSTS | P1 |
| Χωρίς healthchecks και restart policies | [docker/docker-compose.yml](../../../docker/docker-compose.yml)· μόνο το knowledge έχει `/health` και `/ready` | P2 |
| Χωρίς Actuator και metrics στο backend | Δεν υπάρχει εξάρτηση `spring-boot-starter-actuator` | P2, P4 |
| MinIO Community Edition | Το project δεν συντηρείται και δεν βγάζει επίσημα images από τον Οκτώβριο του 2025· τρέχουμε το community build `pgsty/minio` | P2 |
| MailHog χωρίς pinned έκδοση | `docker-compose.yml` | P2 |
| Ο assistant τρέχει στον host | `../ergohub-assistant.sh` με `BRAIN=claude-cli` πάνω σε Unix socket· δεν υπάρχει server εκεί που θα γίνει το deploy | P2 |
| Rate limiter στη μνήμη | [RequestRateLimiter.java](../../../src/main/java/dit/hua/gr/backend/service/RequestRateLimiter.java) με `ConcurrentHashMap`· αρκεί για ένα instance, χάνεται σε κάθε restart. Η IP του πελάτη βγαίνει σωστά χάρη στο `server.forward-headers-strategy=native` ([application.properties:78](../../../src/main/resources/application.properties#L78)), μένει όμως να ελεγχθεί πίσω από το πραγματικό edge | P2 |
| Χωρίς backups και άσκηση επαναφοράς για production | Υπάρχουν μόνο τοπικά dumps και το `scripts/db/compose.drill.yml` | P3 |
| Χωρίς structured logs και error tracking | Logs σε απλό κείμενο, κανένα request id | P4 |
| Χωρίς self-service εξαγωγή και διαγραφή δεδομένων (GDPR άρθρα 15, 17, 20) | Μόνο το `DELETE /api/users/{id}` του admin ([UserController.java:70](../../../src/main/java/dit/hua/gr/backend/controller/UserController.java#L70)) | P5 |
| Ο assistant δεν δηλώνει ότι είναι AI | Το panel γράφει «Ρώτα το ErgoHub» και υπογράφει «ErgoHub» ([el.ts](../../../frontend/src/i18n/el.ts))· ο AI Act, άρθρο 50(1), ισχύει από 02-08-2026 | P5 |
| Τα κείμενα πολιτικής δεν έχουν ελεγχθεί νομικά | Οι πολιτικές του RAG είναι `legal_review: pending` | P5 |
| Το rotation των secrets δεν έχει γίνει | Φάση 0 του audit, ανοιχτή | P0 |

## Αρχές για όλες τις φάσεις

- **Ένα image ανά commit.** Το CI χτίζει ένα image με tag το SHA. Το ίδιο image πάει πρώτα σε staging και μετά σε production, χωρίς να ξαναχτιστεί.
- **Πρώτα staging.** Καμία αλλαγή δεν φτάνει στην production αν δεν έχει περάσει smoke test στο staging.
- **Πρώτα rollback, μετά διόρθωση.** Αν ένα deploy χαλάσει κάτι, επιστρέφουμε στο προηγούμενο image και μετά ψάχνουμε την αιτία.
- **Migrations σε δύο βήματα (expand/contract).** Πρώτα προσθέτουμε τη νέα στήλη ή πίνακα, μετά αλλάζει ο κώδικας, και η παλιά στήλη φεύγει σε επόμενη έκδοση. Έτσι το rollback του κώδικα δεν σπάει τη βάση.
- **Τα seed δεδομένα δεν φτάνουν ποτέ στην production.** Η production ξεκινά άδεια, με έναν admin.
- **Η είσοδος με κωδικό μένει όπως είναι.** Καμία αλλαγή σε auth, Spring Boot ή headers δεν επιτρέπεται να τη χαλάσει. Το E2E της εισόδου τρέχει σε κάθε φάση.
- Οι κανόνες του [CLAUDE.md](../../../CLAUDE.md) ισχύουν όπως πάντα: branch `redesign`, Conventional Commits, καμία AI attribution, κανένα push χωρίς έγκριση.

## Προϋποθέσεις

- [ ] Κλείσιμο του audit, μαζί με τις 6 αποφάσεις της 03-12-2026, το review και το push.
- [ ] Chat P1.
- [ ] Φάσεις 2–6 του RAG, με τα gates της φάσης 2: false abstention ≤ 0,05 και leakage 0. Στις 03-12-2026 το abstention ήταν 0,077 (2 στα 26).
- [ ] Rotation των secrets από τον owner (φάση 0 του audit).

---

## P0: αποφάσεις και secrets (owner)

- Ο owner απαντά στις [αποφάσεις](#αποφάσεις-του-owner). Χωρίς τις 1–6 δεν ξεκινά η P2.
- Έλεγχος του rotation: ένα token υπογεγραμμένο με το παλιό JWT key παίρνει 401· το παλιό Gmail app password δεν δουλεύει πια.
- Ο owner ανοίγει τους λογαριασμούς: domain, hosting, email provider, error tracking, LLM provider. Τα κλειδιά τα κρατά μόνο ο ίδιος.

**Ολοκληρώνεται όταν:** όλες οι αποφάσεις έχουν απάντηση και το rotation έχει αποδειχθεί με test.

## P1: CI και ασφάλεια κώδικα

**Δουλειά:**

- **GitHub Actions** σε κάθε push και pull request:
  - backend: `mvn verify` (unit και integration tests με Testcontainers)·
  - frontend: eslint, `tsc`, Vitest, `vite build`·
  - Python (knowledge, assistant): ruff, mypy, pytest·
  - build των Docker images·
  - Playwright smoke test (είσοδος, αναζήτηση, δημιουργία project) πάνω στα images που μόλις χτίστηκαν.

  Με cache για Maven, npm και pip. Το `ergohub-mcp` παίρνει δικό του workflow στο δικό του repo.
- **Σάρωση:**
  - CodeQL για Java, TypeScript και Python·
  - Dependabot για Maven, npm, pip, Docker και Actions·
  - gitleaks σε όλο το ιστορικό, με baseline για τα secrets που έχουν ήδη αλλάξει·
  - Trivy στα images·
  - SBOM σε μορφή CycloneDX για κάθε image.
- **Branch protection:** κανένα merge χωρίς πράσινο CI.
- **Αναβάθμιση Spring Boot** στη νεότερη γραμμή με δωρεάν υποστήριξη (4.1 ή νεότερη), σε δικό της αναλυτικό πλάνο. Αλλάζουν τα Jackson 3 και Spring Security 7, άρα υπάρχει ρίσκο για JSON και auth. Η είσοδος με κωδικό και το OAuth ελέγχονται με E2E πριν και μετά.
- **Security headers** στο nginx:
  - CSP πρώτα σε `Report-Only` για μία εβδομάδα στο staging, μετά σε enforce·
  - `Referrer-Policy: strict-origin-when-cross-origin`·
  - `Permissions-Policy`·
  - `frame-ancestors 'none'` στη θέση του `X-Frame-Options`·
  - αφαιρείται το `X-XSS-Protection`·
  - ένα Playwright test ελέγχει ότι τα headers υπάρχουν.
- **Jenkins:** ό,τι αποφασίσει ο owner στην απόφαση 7.
- **Ταυτόχρονες εγγραφές με όμοια ονόματα** (nit του review, 03-12-2026): ο έλεγχος στο `DisplayNames` γίνεται πριν από την αποθήκευση και τα ευρετήρια του V27 δεν είναι unique, γιατί κρατιούνται τα παλιά διπλότυπα. Πριν από τη δημόσια λειτουργία μπαίνει `pg_advisory_xact_lock` πάνω στο κλειδί του ονόματος, στην ίδια transaction με τον έλεγχο και την αποθήκευση, με test που στέλνει δύο ταυτόχρονες εγγραφές.

**Ρίσκα:**
- Flaky tests: πριν ενεργοποιηθεί το branch protection, η σουίτα τρέχει 10 φορές στη σειρά. Όποιο test αποτύχει έστω και μία φορά διορθώνεται.
- Η CSP μπορεί να σπάσει το WebSocket, τις εικόνες από το S3 ή τον assistant. Γι' αυτό ξεκινά σε `Report-Only`.

**Ολοκληρώνεται όταν:** το CI είναι πράσινο 10 φορές στη σειρά· δεν υπάρχει ανοιχτό high ή critical εύρημα· το securityheaders.com δίνει A.

## P2: υποδομή και deploy

**Προτεινόμενη επιλογή (A):** ένα VM στην ΕΕ για production και ένα μικρότερο για staging, με Docker Compose και Caddy για HTTPS μέσω Let's Encrypt.

Γιατί όχι Kubernetes από την αρχή: για ένα instance ανά υπηρεσία, το Kubernetes προσθέτει control plane, ingress, cert-manager και πολύ περισσότερα σημεία αποτυχίας, χωρίς να κερδίζεις διαθεσιμότητα. Ο φάκελος [kubernetes/](../../../kubernetes/) μένει ως τεκμηριωμένος δρόμος για όταν χρειαστεί οριζόντια κλιμάκωση.

**Δουλειά:**

- **Healthchecks και restart:**
  - `restart: unless-stopped` σε όλες τις υπηρεσίες·
  - Actuator με liveness και readiness, μόνο στο εσωτερικό δίκτυο·
  - healthcheck για postgres, backend, knowledge και storage·
  - `depends_on` με `condition: service_healthy`.
- **Compose για production,** χωρίς MailHog και Jenkins, με ανοιχτές μόνο τις θύρες 80 και 443.
- **HTTPS:** HSTS σε βήματα (1 μέρα, 1 εβδομάδα, 1 χρόνος), βαθμός A στο SSL Labs.
- **Object storage:** διαχειριζόμενο S3 στην ΕΕ στη θέση του MinIO. Τα αρχεία μεταφέρονται με `rclone` και ένα integration test ελέγχει upload και download.
- **Email:** provider με DPA, SPF, DKIM και DMARC (πρώτα `p=none`, μετά `quarantine`), και webhook για bounces.
- **Assistant σε container:**
  - LLM provider με API key στη θέση του τοπικού claude-cli·
  - όριο ανά χρήστη και ανά μέρα·
  - ανώτατο μηνιαίο κόστος ρυθμισμένο στον ίδιο τον provider·
  - flag που κλείνει τον assistant χωρίς deploy.

  Το Unix socket μένει μόνο για τοπική χρήση.
- **Secrets:** SOPS με age. Κανένα secret σε `.env` μέσα στο repo.
- **Pipeline deploy:**
  - images στο GHCR με tag το SHA·
  - αυτόματο deploy στο staging·
  - deploy στην production μόνο με χειροκίνητη έγκριση·
  - smoke test μετά από κάθε deploy, αυτόματο rollback αν αποτύχει.
- **Rate limiter:** test ότι η IP του πελάτη φτάνει σωστά μέσα από το Caddy, δηλαδή ότι δύο διαφορετικοί πελάτες δεν μοιράζονται το ίδιο όριο.
- Ενημέρωση ή αρχειοθέτηση των [azure/](../../../azure/), [kubernetes/](../../../kubernetes/) και [ansible/](../../../ansible/) σύμφωνα με την απόφαση 3.

**Ολοκληρώνεται όταν:** ένα καθαρό VM γίνεται staging με μία εντολή σε ≤ 15 λεπτά· το rollback χρειάζεται ≤ 5 λεπτά, με χρονόμετρο.

## P3: αντίγραφα ασφαλείας και επαναφορά

**Δουλειά:**

- **Postgres:** pgBackRest ή WAL-G, με συνεχή αρχειοθέτηση WAL για point-in-time recovery. Κρυπτογραφημένα αντίγραφα σε άλλον provider από αυτόν του VM.
- **Object storage:** versioning στο bucket και νυχτερινό αντίγραφο σε δεύτερη τοποθεσία.
- **Knowledge index:** δεν παίρνει backup, ξαναχτίζεται από τη βάση. Ο χρόνος που χρειάζεται μετράει στο RTO.
- **Άσκηση επαναφοράς:** σε καινούριο VM, με χρονόμετρο, κάθε τρίμηνο. Το αποτέλεσμα καταγράφεται στο `docs/ops/`.
- **Alert** όταν το τελευταίο επιτυχημένο backup είναι παλιότερο από 26 ώρες.

**Ολοκληρώνεται όταν:** μια επαναφορά σε συγκεκριμένη χρονική στιγμή χάνει λιγότερα από 15 λεπτά δεδομένων και ολοκληρώνεται σε λιγότερο από 2 ώρες.

## P4: παρακολούθηση

**Δουλειά:**

- **Logs** σε JSON με request id από το nginx ως τη βάση. Ένα test ελέγχει ότι κανένα token, κωδικός ή link επαναφοράς δεν γράφεται στα logs.
- **Metrics:** Micrometer με Prometheus, exporters για postgres και node, dashboards για latency, σφάλματα, χρήση CPU και μνήμης, και κόστος LLM.
- **Error tracking** για backend και frontend, με ιδιωτικά source maps και φιλτράρισμα προσωπικών δεδομένων πριν φύγουν.
- **Uptime monitor** από εξωτερικό σημείο.
- **Alerts:**
  - υπηρεσία εκτός για 2 λεπτά·
  - 5xx > 2% για 5 λεπτά·
  - δίσκος > 80%·
  - πιστοποιητικό που λήγει σε < 14 μέρες·
  - κόστος LLM > 80% του ορίου·
  - backup παλιότερο από 26 ώρες.
- **Runbooks** στο `docs/ops/`, ένα για κάθε alert: τι σημαίνει, πώς το επιβεβαιώνεις, τι κάνεις.
- **Game day:** σβήνουμε σκόπιμα το backend, γεμίζουμε τον δίσκο του staging, κόβουμε το LLM. Κάθε alert πρέπει να φτάσει και κάθε runbook να δουλέψει.

**Ολοκληρώνεται όταν:** το game day περνά χωρίς alert που δεν ήρθε ή runbook που δεν έφτανε.

## P5: νομικά και συμμόρφωση (παράλληλα από την P2)

**Δουλειά:**

- **Ταυτότητα του operator:** ποιος είναι νομικά υπεύθυνος για την πλατφόρμα (απόφαση 2). Τα στοιχεία του μπαίνουν στους όρους, στην πολιτική απορρήτου και σε σελίδα επικοινωνίας.
- **AI disclosure (AI Act, άρθρο 50(1)):** το panel του assistant λέει καθαρά ότι μιλάς με AI σύστημα, από το πρώτο μήνυμα.
- **GDPR:**
  - αρχείο δραστηριοτήτων επεξεργασίας·
  - DPA με κάθε επεξεργαστή (hosting, email, storage, error tracking, LLM)·
  - καταγραφή διαβιβάσεων εκτός ΕΕ·
  - πίνακας διατήρησης δεδομένων·
  - διαδικασία για παραβίαση δεδομένων με ενημέρωση της Αρχής Προστασίας Δεδομένων μέσα σε 72 ώρες.
- **Self-service για τον χρήστη:** εξαγωγή των δεδομένων του σε JSON και διαγραφή λογαριασμού, με E2E test.
- **Browser storage:** καταγραφή όλων των cookies και των κλειδιών του localStorage. Από αυτή την καταγραφή κρίνεται αν χρειάζεται cookie banner.
- **DSA:** σημείο επικοινωνίας, όροι χρήσης, μηχανισμός αναφορών και αιτιολόγηση όταν αφαιρείται περιεχόμενο. Ο δικηγόρος κρίνει αν ισχύει η εξαίρεση για πολύ μικρές και μικρές επιχειρήσεις (άρθρο 19).
- **Κανονισμός P2B:** δημοσίευση των κριτηρίων κατάταξης στην αναζήτηση (η πολιτική `ranking` του RAG).
- **Ερωτήσεις προς δικηγόρο ή λογιστή:**
  - αν το ελληνικό νομοσχέδιο για την Οδηγία 2024/2831 (εργασία μέσω πλατφορμών) αγγίζει το ErgoHub, ειδικά για αλγοριθμικές αποφάσεις και ανθρώπινο έλεγχο·
  - αν ισχύει το DAC7 (ν. 5047/2023, αναφορά έως 31 Ιανουαρίου) όταν η πλατφόρμα δεν διαχειρίζεται πληρωμές·
  - τι ζητά ο European Accessibility Act.
- **Πολιτικές του RAG:** περνούν σε `legal_review: reviewed` και ενεργοποιείται το gate `ERGOHUB_PUBLIC_DEPLOY` στο pipeline.

**Ολοκληρώνεται όταν:** ο δικηγόρος έχει εγκρίνει γραπτά όρους, πολιτική απορρήτου και AI disclosure, και τα E2E της εξαγωγής και της διαγραφής περνούν.

## P6: φορτίο, έλεγχος ασφαλείας και κυκλοφορία

**Δουλειά:**

- **Load test με k6:** ρεαλιστικό μείγμα (αναζήτηση, προφίλ, chat, αιτήσεις) με 100 χρήστες για 30 λεπτά, μετά αύξηση ως το σημείο που σπάει. Καταγράφεται πού σπάει και γιατί.
- **Έλεγχος ασφαλείας:**
  - ZAP baseline και authenticated scan·
  - ASVS checklist·
  - IDOR σε κάθε endpoint με id·
  - uploads (τύπος, μέγεθος, path)·
  - auth στο WebSocket·
  - prompt injection στον assistant και στο RAG·
  - rate limit μέσα από το πραγματικό edge.
- **Εξωτερικό pentest:** προαιρετικό (απόφαση 11).
- **Admin με passkey.** Κανένας demo λογαριασμός στην production.
- **Launch checklist:** DNS, πιστοποιητικά, backups πράσινα, alerts δοκιμασμένα, νομικά κείμενα δημοσιευμένα, άδεια βάση με έναν admin.
- **Κλειστή beta** για 2–4 εβδομάδες με λίγους πραγματικούς χρήστες. Μετά ο owner αποφασίζει αν θα ανοίξει.

**Ολοκληρώνεται όταν:** τα κριτήρια της ενότητας «Τι σημαίνει production-grade» είναι όλα πράσινα και ο owner λέει «ναι».

---

## Αποφάσεις του owner

| # | Ερώτηση | Πρόταση |
|---|---|---|
| 1 | Πραγματική δημόσια κυκλοφορία ή στάση στο staging για τις συνεντεύξεις; | Υλοποίηση ως την P4· οι P5 και P6 με χωριστή απόφαση |
| 2 | Ποιος είναι ο νομικός operator: φυσικό πρόσωπο, ατομική επιχείρηση ή εταιρεία; Και οι δύο συγγραφείς; | Χωρίς πρόταση, θέλει λογιστή |
| 3 | Hosting: A ένα VM στην ΕΕ με Compose, B διαχειριζόμενο Kubernetes, C PaaS | A |
| 4 | Object storage διαχειριζόμενο ή σε δικό μας server; | Διαχειριζόμενο |
| 5 | Domain και email provider | Provider στην ΕΕ με DPA |
| 6 | LLM provider και μηνιαίο όριο κόστους (απόφαση 8 του RAG) | Χωρίς πρόταση πριν από τη μέτρηση της P6 |
| 7 | Jenkins: ανανέωση, διατήρηση ή απόσυρση; | GitHub Actions ως κύριο CI· ανανέωση ενός Jenkinsfile μόνο για τις συνεντεύξεις |
| 8 | RPO, RTO και διάρκεια διατήρησης backups | 15 λεπτά, 2 ώρες, 30 μέρες |
| 9 | Παρακολούθηση σε SaaS (στην ΕΕ) ή σε δικό μας server; | SaaS |
| 10 | Επανεγγραφή του git history για τα παλιά secrets; | Όχι. Όποιος έκανε clone κρατά το ιστορικό· αυτό που προστατεύει είναι το rotation |
| 11 | Εξωτερικό pentest; | Προαιρετικό, πριν μπουν πληρωμές |
| 12 | Διαθεσιμότητα 99,5% ή 99,9%; | 99,5% |

## Κόστος

Τιμές της 03-12-2026, χωρίς ΦΠΑ. Είναι εκτιμήσεις και ξαναελέγχονται στην P0.

| Είδος | Μηνιαίο κόστος | Σημείωση |
|---|---|---|
| VM production (Hetzner CX33, 4 vCPU, 8 GB) | περίπου €8,50–9 | Συχνά μη διαθέσιμο· εναλλακτικά CPX32 στα €35,99. Οι τιμές ανέβηκαν την 1-4 και στις 15-6-2026 |
| VM staging | περίπου €5–9 | Μπορεί να σβήνει όταν δεν χρησιμοποιείται |
| GitHub Actions | €0 | Δωρεάν για δημόσια repos με τους κανονικούς runners |
| Object storage, email, error tracking | λίγα ευρώ ή δωρεάν πακέτα | Ανάλογα με τον provider |
| LLM | μετριέται στην P6 | Με σκληρό όριο στον provider |
| Δικηγόρος | εφάπαξ | Ανάλογα με το εύρος |

Γιατί 8 GB RAM: στο :3020 μέτρησα περίπου 1,8 GB σε ηρεμία (backend 856 MB, knowledge 585 MB, storage 210 MB, postgres 83 MB). Το knowledge φτάνει τα 3 GB όταν ξαναχτίζει το index, και χρειάζεται χώρος για cache του λειτουργικού και για αιχμές. Με 4 GB το VM θα έκανε swap σε κάθε rebuild.

## Σειρά και εκτίμηση

P0 → P1 → P2 → P3 → P4 → P6, με την P5 παράλληλα από την P2.

| Φάση | Sessions |
|---|---|
| P0 | 1 |
| P1 | 4–6 |
| P2 | 4–5 |
| P3 | 2 |
| P4 | 3 |
| P5 | 2–3 |
| P6 | 3 |
| **Σύνολο** | **περίπου 19–23** |

Η εκτίμηση αναθεωρείται μετά την P1, όταν θα ξέρουμε πόσο κόστισε η αναβάθμιση του Spring Boot.

## Τι ακολουθεί

Τα κύματα 2 και 3 του next-gen backlog μετά την P6. Οι πληρωμές μπαίνουν τελευταίες, γιατί φέρνουν PCI DSS, PSD2 και πιθανότατα DAC7.

## Εκτός πεδίου

- Υψηλή διαθεσιμότητα (πολλά VMs, replica βάσης, load balancer).
- Εφαρμογές για κινητά.
- Πιστοποιήσεις ISO 27001 και SOC 2.

## Πηγές

Πρόσβαση στις 03-12-2026.

- [Hetzner: price adjustment](https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/)
- [Northflank: Hetzner cloud server price increases](https://northflank.com/blog/hetzner-cloud-server-price-increases)
- [Findstack: Hetzner price increase 2026](https://findstack.com/resources/hetzner-price-increase-2026)
- [GitHub: about billing for GitHub Actions](https://docs.github.com/en/billing/managing-billing-for-github-actions/about-billing-for-github-actions)
- [Jenkins: hardware recommendations](https://www.jenkins.io/doc/book/scaling/hardware-recommendations/)
- [Spring: Spring Boot 3.5.16 available now](https://spring.io/blog/2026/06/25/spring-boot-3-5-16-available-now/)
- [endoflife.ai: Spring Boot 4.0](https://endoflife.ai/spring-boot/4.0)
- [MinIO repository](https://github.com/minio/minio)
- [InfoQ: MinIO S3 API alternatives](https://infoq.com/news/2025/12/minio-s3-api-alternatives/)
- [Goodwin: EU AI Act transparency obligations now in force](https://www.goodwinlaw.com/en/insights/publications/2026/08/alerts-technology-dpc-eu-ai-act-transparency-obligations-now-in-force)
- [CMS: Digital Omnibus on AI, implementation timeline](https://cms.law/en/esp/legal-updates/eu-ai-act-developments-key-political-agreement-on-the-digital-omnibus-on-ai-implementation-timeline-and-transparency-consultation)
- [DSA, άρθρο 19](https://www.springlex.eu/en/packages/dsa/dsa-regulation/article-19/)
- [Cooley: the Digital Services Act](https://www.cooley.com/services/practice/european-tech-regulation/digital-markets-competition-consumers/the-digital-services-act/future-act)
- [Greek City Times: AI labour bill](https://greekcitytimes.com/2026/11/22/ai-labour-bill/)
- [Remote Work Europe: Greece platform workers bill consultation](https://remoteworkeurope.eu/news/2026/greece-ai-at-work-platform-workers-bill-consultation/)
- [ΑΑΔΕ: DAC7](https://www.aade.gr/en/aeoi-automatic-exchange-information-dac7)
- [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/)
