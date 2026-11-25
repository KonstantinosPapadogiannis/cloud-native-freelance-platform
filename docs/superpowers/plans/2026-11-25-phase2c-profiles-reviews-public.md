# Φάση 2γ + 2δ: προφίλ, portfolio, κριτικές, δημόσια endpoints, ergohub-mcp

**Goal:** Entities και endpoints που χρειάζεται το v2 (κάρτες freelancers, portfolio, κριτικές, στατιστικά) και συγχρονισμός του `ergohub-mcp` με το νέο backend.

**Spec:** `/home/papadooo/.claude/plans/design-prompt-redesign-md-hazy-puppy-*.md` (ενότητες 2γ, 2δ, Α5, Α6). Κανόνες git όπως στο `CLAUDE.md`: branch `redesign`, χωρίς push, χωρίς AI attribution.

## Αποφάσεις

- Τα νέα tables δημιουργούνται από το Hibernate (`ddl-auto=update`), χωρίς νέο Flyway migration: δεν αλλάζει υπάρχων πίνακας. Κανένα νέο enum σε string στήλη (αποφεύγεται το λάθος του V7).
- Κατηγορίες: reference data, seed idempotent με `CommandLineRunner` (όχι στο profile `test`).
- Εικόνες (avatar, portfolio) στο MinIO με κλειδί `public/img-<uuid>.<ext>`, επιτρεπτά jpeg/png/webp ≤ 5 MB, σερβίρονται από `GET /api/public/media/{key}` μόνο όταν το κλειδί ταιριάζει στο pattern.
- Κριτική: μόνο σε COMPLETED project, από τον πελάτη ή τον ανατεθειμένο freelancer προς τον άλλο, μία ανά (project, author). Admin δεν κρίνει. Νέο `REVIEW_RECEIVED` (params: projectId, projectTitle, username, rating).
- Η σειρά της δημόσιας λίστας: μέσος όρος κριτικών φθίνουσα (χωρίς κριτικές τελευταίοι), μετά `displayName`. Εμφανίζονται μόνο εγκεκριμένοι freelancers με προφίλ. Τα δημόσια DTOs δεν έχουν email ή password.
- Το `PROJECT_COMPLETED` ειδοποιεί ήδη τον άλλο συμμετέχοντα. Δεν αλλάζει.

## Tasks

- [x] **T1 Model + repositories:** `Category`, `FreelancerProfile`, `PortfolioItem`, `Review`, repositories, νέο `ErrorCode` (`REVIEW_DUPLICATE`, `INVALID_IMAGE`), `NotificationType.REVIEW_RECEIVED`.
- [x] **T2 Προφίλ και portfolio (FREELANCER):** `GET/PUT /api/me/profile`, `POST /api/me/profile/avatar`, `POST/PUT/DELETE /api/me/portfolio`. Tests.
- [x] **T3 Κριτικές:** `POST/GET /api/projects/{id}/reviews`, `GET /api/me/reviews`, ειδοποίηση. Tests.
- [x] **T4 Δημόσια endpoints:** freelancers (q, category, city, page, size), `{username}`, portfolio/recent, categories, stats, media. `permitAll`. Tests (και ότι δεν υπάρχει email/password).
- [x] **T5 Στατιστικά:** `GET /api/admin/stats`, `GET /api/freelancer/stats`. Tests.
- [x] **T6 Verify + commits:** `./mvnw test` ολόκληρο, ενημέρωση `scripts/audit/live_audit.py` και audit doc. Ένα commit ανά task.
- [x] **T7 ergohub-mcp (2δ):** branch `redesign` από `master`, `client.py`/`views.py`/`server.py` στα νέα paths, tools για κριτικές και συζητήσεις, tests με respx, `pytest -q`.
