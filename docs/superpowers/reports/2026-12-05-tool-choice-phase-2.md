# Επιλογή εργαλείου του assistant μετά τη φάση 2 (Task 13), 2026-12-05

Τρίτη μέτρηση, με τον κώδικα του `redesign` (`30ac349`) και τα 31 εργαλεία του MCP server `ergohub-mcp` `bbe5d52`
(τα 29 της προηγούμενης μέτρησης και τα `get_policy`, `explain_availability`). Οι προηγούμενες: `2026-11-30-tool-choice-baseline.md`
και `2026-12-03-tool-choice-baseline.md`.

## Πώς μετρήθηκε

- 62 ερωτήσεις στα ελληνικά, 2 ανά εργαλείο (`assistant/eval/tool_choice/cases.jsonl`): οι 58 της προηγούμενης μέτρησης και 4 για τα νέα εργαλεία.
- Assistant με `BRAIN=claude-cli`, μοντέλο `sonnet`, στο seed stack :3020 (API :8098, MCP :8775), κώδικας assistant από export του `30ac349`. Το :3010 δεν χρησιμοποιήθηκε.
- Κάθε ερώτηση σε νέα συνομιλία, καμία κάρτα επιβεβαίωσης δεν εγκρίθηκε. Προσωρινοί λογαριασμοί πελάτη και freelancer, που διαγράφηκαν μετά. Οι ερωτήσεις διαχειριστή έτρεξαν στα δεδομένα του demo. Πριν το run πάρθηκε dump· μετά το run οι χρήστες (32) και τα έργα (61) είναι όσα και πριν.
- Μία εκτέλεση. Εντολή: `python -m eval.tool_choice.run --assistant http://localhost:3020 --api http://localhost:3020 --out results.json`.

## Αποτέλεσμα και gates

| | Ερωτήσεις | Κλήθηκε | Πρώτο | Gate | Κατάσταση |
|---|---|---|---|---|---|
| Τα 29 παλιά εργαλεία | 58 | 57 (98%) | 56 (97%) | 58 κληθέντα, 56 πρώτα | **κληθέντα: δεν πιάνεται**, πρώτα: πιάνεται |
| Τα 2 νέα (`get_policy`, `explain_availability`) | 4 | 4 | 3 | δεν υπάρχει gate | |
| **Σύνολο** | **62** | **61 (98%)** | **59 (95%)** | | |

Σφάλματα: 0. Χρόνος ανά ερώτηση: διάμεσος 4,5 s, μέγιστος 11,7 s.

## Όσα δεν πήγαν όπως αναμενόταν

- **`review_counterpart-1` (CLIENT): δεν κλήθηκε.** «Βάλε στον freelancer του project 1 βαθμολογία 5 με σχόλιο …». Ο assistant κάλεσε `get_project`, `explain_availability`, `my_projects` και δεν πρότεινε αλλαγή. Στην προηγούμενη μέτρηση το ίδιο case είχε περάσει. Η μόνη διαφορά στα εργαλεία είναι το `explain_availability`, που κλήθηκε εδώ πριν από οποιαδήποτε ενέργεια. Δεν ξέρω αν φταίει το νέο εργαλείο ή ο θόρυβος μιας εκτέλεσης: το case δεν επαναλήφθηκε και το gate μένει ανεκπλήρωτο.
- `review_project-1` (ADMIN): πρώτο κλήθηκε το `get_project`, το `review_project` δεύτερο. Το ίδιο είχε γίνει και στις 03-12.
- `get_policy-2` (FREELANCER): πρώτο κλήθηκε το `search_knowledge` για να βρει τον κανόνα, μετά το `get_policy`. Εύλογη σειρά.
- Το `apply_to_project`, που στις 03-12 είχε 1/2 πρώτο, τώρα 2/2.

## Όρια

- Δύο ερωτήσεις ανά εργαλείο και μία εκτέλεση: δεν μετριέται η διακύμανση. Ένα case που χάνεται δίνει 98%, και το gate «58/58» δεν αντέχει καθόλου θόρυβο.
- Τις ερωτήσεις τις έγραψε το Claude, όχι πραγματικοί χρήστες. Τα αποτελέσματα εξαρτώνται από τα δεδομένα του :3020 εκείνης της στιγμής.
- Το `search_knowledge` γράφει γραμμή στο query log: μετά το run το log έχει 4 γραμμές από τις ερωτήσεις αυτής της μέτρησης.

## Ανά εργαλείο

| Tool | Ρόλοι ερώτησης | Κλήθηκε | Πρώτο |
|---|---|---|---|
| `admin_overview` | ADMIN | 2/2 | 2/2 |
| `applications_to_my_projects` | CLIENT | 2/2 | 2/2 |
| `apply_to_project` | FREELANCER | 2/2 | 2/2 |
| `complete_project` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `decide_application` | CLIENT | 2/2 | 2/2 |
| `explain_availability` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `find_open_projects` | FREELANCER | 2/2 | 2/2 |
| `get_policy` | CLIENT, FREELANCER | 2/2 | 1/2 |
| `get_project` | ADMIN, FREELANCER | 2/2 | 2/2 |
| `list_all_projects` | ADMIN | 2/2 | 2/2 |
| `list_conversations` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `list_notifications` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `list_reports` | ADMIN | 2/2 | 2/2 |
| `list_users` | ADMIN | 2/2 | 2/2 |
| `mark_all_notifications_read` | ADMIN, CLIENT | 2/2 | 2/2 |
| `my_applications` | FREELANCER | 2/2 | 2/2 |
| `my_assigned_projects` | FREELANCER | 2/2 | 2/2 |
| `my_assistant_actions` | ADMIN, CLIENT | 2/2 | 2/2 |
| `my_projects` | CLIENT | 2/2 | 2/2 |
| `my_reviews` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `post_project` | CLIENT | 2/2 | 2/2 |
| `project_reviews` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `read_project_chat` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `review_counterpart` | CLIENT, FREELANCER | 1/2 | 1/2 |
| `review_project` | ADMIN | 2/2 | 1/2 |
| `search_freelancers` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `search_knowledge` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `send_project_message` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `set_user_approval` | ADMIN | 2/2 | 2/2 |
| `update_report` | ADMIN | 2/2 | 2/2 |
| `whoami` | CLIENT, FREELANCER | 2/2 | 2/2 |
