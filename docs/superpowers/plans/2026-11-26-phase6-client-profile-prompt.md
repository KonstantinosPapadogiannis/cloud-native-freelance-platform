# Phase 6 prompt (paste into a fresh session)

Συνέχισε το redesign του ErgoHub στο branch `redesign`. Διάβασε `CLAUDE.md` και αυτό το αρχείο. Οι φάσεις 1 έως 5 είναι committed (dashboards των τριών ρόλων, κοινό footer, ζωντανά νούμερα). Τώρα φτιάχνουμε το **προφίλ πελάτη** (client). Ένα commit ανά task, μην κάνεις push, δουλεύεις μόνο στο `redesign`.

## Στόχος
Ο πελάτης να έχει δικό του προφίλ και να μπορεί να βάζει:
1. **Φωτογραφία προφίλ** (avatar), προαιρετική.
2. **Φωτογραφία αγγελίας** (εικόνα εξωφύλλου του project), προαιρετική, ανά project.

Και τα δύο είναι προαιρετικά: χωρίς εικόνα, όλα δουλεύουν όπως σήμερα (αρχικά στο avatar, ουδέτερο placeholder στην αγγελία). Μην επινοείς δεδομένα στο UI, ό,τι εμφανίζεται έρχεται από το backend.

## Τι υπάρχει ήδη (επαλήθευσέ το πριν βασιστείς πάνω του)
- Freelancer: `FreelancerProfile.avatarKey`, endpoint `POST /api/me/profile/avatar` (multipart, πεδίο `image`) στο `ProfileController`, αποθήκευση με `MinioService.uploadPublicImage(file)` (κλειδί `public/img-<uuid>.<ext>`, έλεγχος με `isPublicImageKey` / `contentTypeOfKey`). Frontend: `uploadAvatar` στο `frontend/src/api/app.ts` και η σελίδα `pages/freelancer/Profile.tsx`. Δες πώς γίνεται η επιλογή αρχείου, το preview, τα όρια τύπου και μεγέθους και πώς σερβίρεται η εικόνα (`avatarUrl` στα DTO). Ξαναχρησιμοποίησε αυτό το μοτίβο, μην ξαναγράψεις upload logic.
- Client: δεν έχει πίνακα προφίλ. Ο `User` και το `Project` (`model/Project.java`: title, description, budget, deadline, client, freelancer) δεν έχουν πεδίο εικόνας.
- Client dashboard: `pages/client/` (Overview, Projects, Applications, `ClientRoutes.tsx`). Το nav έχει «Επισκόπηση», «Τα projects μου», «Αιτήσεις». Η φόρμα project είναι το `ProjectForm` στο `pages/client/Projects.tsx`.
- Το όνομα στην κεφαλίδα (`layouts/RoleShell.tsx`) πάει στο `/freelancer/profile` για freelancer και στο dashboard για τους άλλους ρόλους. Ο client πρέπει να πηγαίνει στο νέο προφίλ του.

## Task 1: Backend, avatar πελάτη
Σχεδίασε το μικρότερο σωστό μοντέλο: είτε νέο πεδίο `avatarKey` στον `User`/πίνακα προφίλ πελάτη, είτε μικρός πίνακας `client_profile`. Το σχήμα της βάσης αλλάζει με migration που ταιριάζει στον τρόπο που το project ήδη διαχειρίζεται το schema (έλεγξε αν υπάρχει Flyway/Liquibase ή `ddl-auto` πριν αποφασίσεις). Endpoints (μόνο για ρόλο CLIENT, με τον έλεγχο ρόλου που χρησιμοποιούν τα υπάρχοντα):
- `GET /api/me/client-profile`: username, email, `avatarUrl` (null αν δεν υπάρχει).
- `POST /api/me/client-profile/avatar` (multipart `image`): ίδια όρια και ίδιος έλεγχος τύπου με τον freelancer.
- `DELETE /api/me/client-profile/avatar`: αφαίρεση φωτογραφίας (και διαγραφή του αντικειμένου από το MinIO αν δεν χρησιμοποιείται αλλού).
Όπου ο πελάτης εμφανίζεται σε public ή admin DTO (π.χ. κάρτα αγγελίας, αιτήσεις), πρόσθεσε `clientAvatarUrl` μόνο αν χρειάζεται από το UI. Integration test στο στυλ του `ProfileReviewPublicIT`: ανέβασμα, ανάγνωση, διαγραφή, απόρριψη μη εικόνας, απαγόρευση σε FREELANCER.

## Task 2: Backend, εικόνα αγγελίας
- Πεδίο `imageKey` στο `Project` και `imageUrl` στα DTO των projects που επιστρέφονται στον client, στον freelancer (λίστα διαθέσιμων) και στον admin.
- `POST /api/project/{id}/image` (multipart `image`) και `DELETE /api/project/{id}/image`. Μόνο ο ιδιοκτήτης client μπορεί να τα καλέσει, και επιτρέπονται σε κάθε κατάσταση του project εκτός από `COMPLETED`.
- Η υπάρχουσα δημιουργία (`POST /api/project/post`) και επεξεργασία (`PUT /api/project/{id}`) δεν πρέπει να χαλάσουν: η εικόνα είναι ξεχωριστό, προαιρετικό βήμα, όχι υποχρεωτικό πεδίο. Έλεγξε και το MCP/ο βοηθός δεν εξαρτάται από τα DTO που αλλάζεις (`~/Downloads/GitHub/ergohub-mcp`).
- Test για τον έλεγχο ιδιοκτησίας και για διαγραφή αντικειμένου όταν διαγράφεται το project.

## Task 3: Frontend, σελίδα «Το προφίλ μου» για τον client
- Νέα σελίδα `pages/client/Profile.tsx` και route στο `ClientRoutes.tsx`, στοιχείο στο nav, και το όνομα/avatar της κεφαλίδας να οδηγεί εκεί.
- Avatar upload με preview, κουμπί «Αφαίρεση φωτογραφίας», μηνύματα επιτυχίας και σφάλματος, disabled κατάσταση κατά το ανέβασμα, έλεγχος τύπου και μεγέθους στον client πριν σταλεί το αίτημα. Αν υπάρχει ήδη κοινό component για avatar (`Avatar` στο RoleShell), δείξε την πραγματική εικόνα όταν υπάρχει, αλλιώς το αρχικό γράμμα.
- Το avatar φαίνεται στην κεφαλίδα του dashboard και όπου ο client εμφανίζεται σε λίστες.
- Όλα τα κείμενα στο `i18n/el.ts`, σε φυσικά ελληνικά.

## Task 4: Frontend, εικόνα στην αγγελία
- Στο `ProjectForm` (δημιουργία και επεξεργασία) προαιρετικό πεδίο «Φωτογραφία αγγελίας» με preview και αφαίρεση. Σε νέο project: πρώτα δημιουργία, μετά ανέβασμα της εικόνας, και αν το ανέβασμα αποτύχει να φαίνεται καθαρά ότι το project αποθηκεύτηκε αλλά η εικόνα όχι, με δυνατότητα επανάληψης.
- Η εικόνα εμφανίζεται στο `ProjectRow` (κάρτα client, κάρτα «Βρες project» του freelancer, λίστα admin) και στη δημόσια σελίδα Jobs αν τα δεδομένα της έρχονται από endpoint που τη φέρνει. Χωρίς εικόνα: καθαρό placeholder, όχι κενό ή σπασμένο εικονίδιο. Σταθερό aspect ratio (π.χ. 16:9) και `object-cover`, ώστε οι κάρτες να μην αλλάζουν ύψος.
- Responsive στα 375px χωρίς οριζόντιο scroll, `alt` text σε κάθε εικόνα, lazy loading.

## Task 5: Έλεγχος και κλείσιμο
- Tests: backend ITs, frontend tests για τη σελίδα προφίλ, το upload (επιτυχία, σφάλμα, μη έγκυρος τύπος) και το `ProjectForm` με και χωρίς εικόνα.
- Πλήρες `npx vitest run`, `npx tsc --noEmit`, `npx eslint src`, και το backend test suite που αγγίζεις.
- Screenshots 1440 και 375 για: προφίλ client (με και χωρίς avatar), φόρμα project, λίστα projects με και χωρίς εικόνες. Πριν δείξεις screenshot, κοίταξέ το: κανένα στοιχείο κομμένο, κενό ή αλληλοκαλυπτόμενο (το footer πρέπει να είναι σε όλο το πλάτος κάτω από το sidebar).
- Tick σε αυτό το αρχείο και σημείωση στο `docs/audit/2026-11-audit.md`.

## Κανόνες
- Δεν επινοείς credentials ούτε πλαστογραφείς tokens. Για έλεγχο σε browser χρησιμοποίησε τους demo λογαριασμούς που δημιουργεί το `scripts/dev/seed_demo_users.py` (τον τρέχει ο owner με τα δικά του credentials). Αν δεν έχουν δημιουργηθεί, ρώτα τον owner.
- Commits στα αγγλικά, Conventional Commits, χωρίς AI attribution. Έλεγχος `git branch --show-current` πριν από κάθε commit.

## Κατάσταση
- [x] Task 1: backend avatar πελάτη (8623c93)
- [x] Task 2: backend εικόνα αγγελίας (41bc184)
- [x] Task 3: σελίδα προφίλ πελάτη (d68e157)
- [x] Task 4: εικόνα στην αγγελία, φόρμα και κάρτες (7d82343)
- [x] Task 5, tests: backend 533 tests, vitest 136, `tsc` καθαρό, `eslint` 0 errors (d8f11a1 διορθώνει ένα παλιό test που εξαρτιόταν από τη σειρά)
- [ ] Task 5, screenshots 1440/375: δεν έγιναν, χρειάζονται τρέχον stack και demo λογαριασμούς του owner
- [ ] `clientAvatarUrl` στα public/admin DTO: παραλείφθηκε, γιατί κανένα UI δεν το χρειάζεται ακόμα (το `ProjectRow` δείχνει μόνο το όνομα του πελάτη)
