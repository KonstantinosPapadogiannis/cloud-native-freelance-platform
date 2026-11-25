# Phase 5 prompt (paste into a fresh session)

Συνέχισε το redesign του ErgoHub στο branch `redesign`. Διάβασε `CLAUDE.md`, `docs/superpowers/plans/2026-11-25-phase4-dashboards.md` και αυτό το αρχείο. Η φάση 4 είναι committed (dashboards και των τριών ρόλων, legacy αφαιρέθηκε). Ο admin έλεγξε το dashboard του και του αρέσει. Τώρα ακολουθούν τα παρακάτω tasks, με τη σειρά. Ένα commit ανά task, μην κάνεις push.

## Task 1: Logo / session bug
Στο admin dashboard, το κλικ στο logo ergohub πηγαίνει στην αρχική ΚΑΙ αποσυνδέει τον χρήστη. Βρες γιατί (ύποπτο: η αρχική ή το PublicLayout καλεί endpoint που δίνει 401 με τον token και ο interceptor στο `api/client.ts` κάνει `removeItem('token')`). Διόρθωσε τη ρίζα του προβλήματος: τα public endpoints δεν πρέπει να ρίχνουν τη συνεδρίαση. Αποφάσισε και υλοποίησε: το logo μέσα σε dashboard πηγαίνει στην αρχή του dashboard του ρόλου (`/admin/dashboard` κ.λπ.), ενώ στη δημόσια αρχική ο συνδεδεμένος χρήστης βλέπει κουμπί «Ο πίνακάς μου» αντί για Σύνδεση/Εγγραφή. Test που καλύπτει ότι η πλοήγηση στην αρχική κρατά το token.

## Task 2: Ένα-ένα τα κουμπιά, σε κάθε dashboard
Πέρνα κάθε κουμπί και κάθε σύνδεσμο σε admin, client, freelancer (sidebar, καμπάνα, avatar/όνομα, αποσύνδεση, φόρμες, κάρτες) και έλεγξε ότι κάνει κάτι λογικό: σωστός προορισμός, σωστή κατάσταση loading/disabled, μήνυμα επιτυχίας ή σφάλματος, ανανέωση δεδομένων μετά την ενέργεια. Το όνομα/avatar στην κεφαλίδα να οδηγεί στο προφίλ (freelancer) ή στη σχετική σελίδα. Καμπάνα: κλικ σε ειδοποίηση την μαρκάρει ως διαβασμένη και πηγαίνει εκεί που αναφέρεται. Κάρτες στατιστικών: κλικ πηγαίνει στη σχετική λίστα (π.χ. «Σε αναμονή έγκρισης» → Χρήστες φιλτραρισμένοι). Η αποσύνδεση να λέγεται «Αποσύνδεση» (το typo διορθώθηκε ήδη στο `i18n/el.ts`, έλεγξε ότι δεν υπάρχει αλλού).

## Task 3: Δυναμικά dashboards
Τα νούμερα έρχονται ήδη από το backend. Κάν' τα ζωντανά: ανανέωση ανά 30 s και όταν το tab ξαναγίνεται ενεργό (`visibilitychange`), με διακριτικό «Ενημερώθηκε πριν Χ δευτ.» και χωρίς να αναβοσβήνει η σελίδα. Στο admin πρόσθεσε φίλτρα και αναζήτηση στις λίστες Χρήστες/Projects/Αναφορές (ρόλος, επαληθευμένος, κατάσταση) και σελιδοποίηση όπου η λίστα είναι μεγάλη (105 χρήστες, 97 projects). Μην επινοείς δεδομένα. Αν λείπει endpoint, γράψε το στο plan αντί να το πλαστογραφήσεις.

## Task 4: Ενιαίο footer + επίσημα λογότυπα πληρωμής
ΔΙΑΤΑΓΗ ΤΟΥ OWNER (τελική, μην ξαναρωτήσεις): το project είναι ακαδημαϊκό, όχι παραγωγής, και ο owner θέλει να εντυπωσιάσει. Τα επίσημα λογότυπα μεθόδων πληρωμής μπαίνουν στο footer. Δεν χρειάζεται επιβεβαίωση και δεν μπαίνει disclaimer.
1. Μελέτη: άνοιξε τα footers πραγματικών freelance/marketplace πλατφορμών (Upwork, Fiverr, Freelancer.com, Contra, Malt, Skywalker.gr) με WebFetch/WebSearch ή screenshot και κατάγραψε ποια brands πληρωμής και ποια στοιχεία (στήλες συνδέσμων, social, γλώσσα/νόμισμα, copyright) έχουν. Τυπικό σύνολο: Visa, Mastercard, American Express, PayPal, Apple Pay, Google Pay. Πρόσθεσε και τα σχετικά με την ελληνική αγορά (π.χ. IRIS, Viva Wallet) αν τα βρεις σε αντίστοιχες πλατφόρμες. Κράτα 6 έως 8 brands.
2. Λογότυπα: κατέβασε τα επίσημα SVG από τα brand/press κιτ ή από το `simple-icons`/`payment-icons` αν η άδεια το επιτρέπει, σε `frontend/src/assets/payments/*.svg`. Κράτα τα αναλλοίωτα στα επίσημα χρώματα, όχι ξανασχεδιασμένα. Σημείωσε την πηγή κάθε αρχείου στο `frontend/src/assets/payments/README.md`.
3. Ένα component `layouts/Footer.tsx` (στήλες συνδέσμων χωρίς νεκρούς συνδέσμους, logo, σύντομη περιγραφή, social, copyright, κάτω σειρά με τα λογότυπα πληρωμής σε λευκές κάρτες στο v2 στυλ). Μπαίνει στα PublicLayout, AppLayout (και τα τρία dashboards) και AuthShell. Responsive στα 375px, `alt` text σε κάθε λογότυπο. Test render και screenshot 1440 και 375.

## Task 5: Credentials για τον έλεγχο των άλλων δύο dashboards
Ο owner ζήτησε credentials freelancer και client για να τα ελέγξει. Δεν τα επινοείς, δεν διαβάζεις DB credentials, δεν πλαστογραφείς tokens. Ο σωστός δρόμος: με τα admin credentials του owner (`ADMIN_USER=... ADMIN_PASS=... python3 scripts/dev/seed_demo.py`) να δημιουργούνται demo χρήστες `demo_client` και `demo_freelancer` με γνωστό κωδικό που ορίζει ο owner (δέξου τον κωδικό από env var `DEMO_PASS`). Ρώτα τον owner τον κωδικό και τα admin credentials στην αρχή, πες του τι θα τρέξει, και δώσε τα ονόματα χρηστών στο τέλος. Ο admin μπορεί επίσης να επαληθεύσει τους χρήστες από τη σελίδα Χρήστες.

## Task 6: Κλείσιμο
375px screenshots ανά ρόλο, τα tests των σελίδων Talent/Profile/Jobs/HowItWorks (φάση 3), πλήρες `npx vitest run`, `npx tsc --noEmit`, `npx eslint src`. Tick στο plan και σημείωση στο `docs/audit/2026-11-audit.md`.

## Checklist (updated 2026-11-26)
- [x] Task 1: logo/session. Root cause: `/api/public/*` answers 200 even with a bad token and the only places that remove the token are the logout button and the 401 handler, so navigating home never ended the session. The landing page simply looked signed out (login/signup buttons). Fixed by making public calls token-free, routing the logo to the role dashboard and showing «Ο πίνακάς μου» to signed-in visitors.
- [x] Task 2: buttons and links walked through for all three roles (stat cards, bell, header user, busy/disabled states, silent CV error).
- [x] Task 3: 30 s + visibilitychange refresh with «Ενημερώθηκε πριν Χ δευτ.», admin filters/search/paging. **Missing endpoints:** admin Users/Projects/Reports return full lists, so filtering and paging are client-side. Fine for ~100 rows; server-side paging (`page`, `size`, `q`, `status`) would be needed for thousands.
- [x] Task 4: shared footer, 6 payment logos from simple-icons (CC0). IRIS and Viva Wallet not added: no verified official SVG source, and the footer study found no evidence for them (the Malt help centre lists Visa, Mastercard, Maestro and says PayPal/Amex are not accepted; Fiverr/Upwork/Freelancer.com/Contra/Skywalker footers could not be fetched, so the brand set follows the typical set from this prompt).
- [x] Task 5: `scripts/dev/seed_demo_users.py` committed; **not run**, it needs the owner's admin credentials and DEMO_PASS.
- [~] Task 6: full `vitest` (132 pass), `tsc` and `eslint` (0 errors) are green; 375px overflow checked on all public pages, `/jobs` fixed. **Not done:** authenticated 375px screenshots per role (no credentials; tokens must not be forged). Run Task 5 first, then screenshot.
