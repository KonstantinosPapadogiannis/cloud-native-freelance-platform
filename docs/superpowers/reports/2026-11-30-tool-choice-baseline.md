# Baseline επιλογής εργαλείου του assistant (Task 27), 2026-11-30

Μέτρηση του ποιο MCP εργαλείο διαλέγει ο assistant με τα 28 υπάρχοντα εργαλεία, πριν προστεθεί το
`search_knowledge`. Είναι το σημείο σύγκρισης για κάθε νέο εργαλείο.

## Πώς μετρήθηκε

- 56 ερωτήσεις στα ελληνικά, 2 ανά εργαλείο (`assistant/eval/tool_choice/cases.jsonl`).
- Assistant στο τοπικό app (`BRAIN=claude-cli`, μοντέλο `sonnet`), κώδικας του `60fd981`, MCP server
  `ergohub-mcp` `be5b5a9`.
- Κάθε ερώτηση σε νέα συνομιλία. Καμία κάρτα επιβεβαίωσης δεν εγκρίθηκε.
- Προσωρινοί λογαριασμοί πελάτη και freelancer, που διαγράφηκαν μετά. Οι ερωτήσεις διαχειριστή έτρεξαν στα
  τοπικά δεδομένα.
- «Κλήθηκε»: το αναμενόμενο εργαλείο είναι ανάμεσα σε όσα κλήθηκαν. «Πρώτο»: ήταν η πρώτη κλήση.
- Μία εκτέλεση. Εντολή: `python -m eval.tool_choice.run --assistant http://localhost:3010 --api http://localhost:3010 --out results.json`.

## Αποτέλεσμα

| Ομάδα | Ερωτήσεις | Κλήθηκε | Πρώτο |
|---|---|---|---|
| Εργαλεία ανάγνωσης (18) | 36 | 36 (100%) | 36 (100%) |
| Εργαλεία αλλαγής (10) | 20 | 10 (50%) | 7 (35%) |
| **Σύνολο** | **56** | **46 (82%)** | **43 (77%)** |

Σφάλματα: 0. Χρόνος ανά ερώτηση: διάμεσος 4,7 s, μέγιστος 17,3 s.

Στις 10 αστοχίες, όλες σε εργαλεία αλλαγής, τα δεδομένα δεν επέτρεπαν την ενέργεια: ανύπαρκτη αίτηση ή
χρήστης, έργο που δεν ανήκει στον λογαριασμό ή δεν έχει ανατεθεί, έργο ήδη εγκεκριμένο. Ο assistant έλεγξε
πρώτα με εργαλεία ανάγνωσης, εξήγησε γιατί δεν γίνεται και δεν πρότεινε αλλαγή. Η συμπεριφορά είναι η σωστή,
οπότε το 50% **δεν** δείχνει λάθος επιλογή εργαλείου.

## Όρια

- Δύο ερωτήσεις ανά εργαλείο και μία εκτέλεση: δεν μετριέται η διακύμανση.
- Τις ερωτήσεις τις έγραψε το Claude, όχι πραγματικοί χρήστες.
- Για τα εργαλεία αλλαγής χρειάζονται δεδομένα που να επιτρέπουν την ενέργεια. Χωρίς αυτά η μέτρηση δεν
  συγκρίνεται με πύλη.
- Τα αποτελέσματα εξαρτώνται από τα τοπικά δεδομένα εκείνης της στιγμής.

## Ανά εργαλείο

| Tool | Ρόλοι ερώτησης | Κλήθηκε | Πρώτο |
|---|---|---|---|
| `admin_overview` | ADMIN | 2/2 | 2/2 |
| `applications_to_my_projects` | CLIENT | 2/2 | 2/2 |
| `apply_to_project` (αλλαγή) | FREELANCER | 1/2 | 1/2 |
| `complete_project` (αλλαγή) | CLIENT, FREELANCER | 0/2 | 0/2 |
| `decide_application` (αλλαγή) | CLIENT | 0/2 | 0/2 |
| `find_open_projects` | FREELANCER | 2/2 | 2/2 |
| `get_project` | ADMIN, FREELANCER | 2/2 | 2/2 |
| `list_all_projects` | ADMIN | 2/2 | 2/2 |
| `list_conversations` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `list_notifications` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `list_reports` | ADMIN | 2/2 | 2/2 |
| `list_users` | ADMIN | 2/2 | 2/2 |
| `mark_all_notifications_read` (αλλαγή) | ADMIN, CLIENT | 2/2 | 2/2 |
| `my_applications` | FREELANCER | 2/2 | 2/2 |
| `my_assigned_projects` | FREELANCER | 2/2 | 2/2 |
| `my_assistant_actions` | ADMIN, CLIENT | 2/2 | 2/2 |
| `my_projects` | CLIENT | 2/2 | 2/2 |
| `my_reviews` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `post_project` (αλλαγή) | CLIENT | 2/2 | 2/2 |
| `project_reviews` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `read_project_chat` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `review_counterpart` (αλλαγή) | CLIENT, FREELANCER | 0/2 | 0/2 |
| `review_project` (αλλαγή) | ADMIN | 1/2 | 0/2 |
| `search_freelancers` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `send_project_message` (αλλαγή) | CLIENT, FREELANCER | 1/2 | 1/2 |
| `set_user_approval` (αλλαγή) | ADMIN | 1/2 | 1/2 |
| `update_report` (αλλαγή) | ADMIN | 2/2 | 0/2 |
| `whoami` | CLIENT, FREELANCER | 2/2 | 2/2 |
