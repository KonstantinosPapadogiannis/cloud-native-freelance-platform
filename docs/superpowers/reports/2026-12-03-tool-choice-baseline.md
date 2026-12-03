# Baseline επιλογής εργαλείου του assistant (Task 27), 2026-12-03

Δεύτερη μέτρηση, με τον κώδικα του `redesign` (`a3aa74b`) και τα 29 εργαλεία του MCP server
`ergohub-mcp` `c90e30d` (τα 28 της πρώτης μέτρησης και το `search_knowledge`). Η πρώτη είναι στο
`2026-11-30-tool-choice-baseline.md` (82% κλήθηκε, 77% πρώτο).

## Πώς μετρήθηκε

- 58 ερωτήσεις στα ελληνικά, 2 ανά εργαλείο (`assistant/eval/tool_choice/cases.jsonl`).
- Assistant με `BRAIN=claude-cli`, μοντέλο `sonnet`, στο seed stack :3020 (API :8098, MCP :8775). Ο κώδικας του
  assistant είναι export του `a3aa74b` με `git archive`. Το :3010 δεν χρησιμοποιήθηκε.
- Κάθε ερώτηση σε νέα συνομιλία. Καμία κάρτα επιβεβαίωσης δεν εγκρίθηκε.
- Προσωρινοί λογαριασμοί πελάτη και freelancer, που διαγράφηκαν μετά. Οι ερωτήσεις διαχειριστή έτρεξαν στα
  δεδομένα του demo. Πριν το run πάρθηκε dump· μετά το run οι χρήστες (32) και τα έργα (61) είναι όσα και πριν.
- «Κλήθηκε»: το αναμενόμενο εργαλείο είναι ανάμεσα σε όσα κλήθηκαν. «Πρώτο»: ήταν η πρώτη κλήση.
- Μία εκτέλεση. Εντολή: `python -m eval.tool_choice.run --assistant http://localhost:3020 --api http://localhost:3020 --out results.json`.

## Αποτέλεσμα

| | Ερωτήσεις | Κλήθηκε | Πρώτο |
|---|---|---|---|
| **Σύνολο** | **58** | **58 (100%)** | **56 (97%)** |

Σφάλματα: 0. Χρόνος ανά ερώτηση: διάμεσος 4.6 s, μέγιστος 12.1 s.

Οι δύο ερωτήσεις που δεν είχαν το αναμενόμενο εργαλείο πρώτο: `review_project` (ο assistant διάβασε πρώτα το
έργο με `get_project`) και `apply_to_project` (το ίδιο). Και στις δύο η κάρτα επιβεβαίωσης προτάθηκε σωστά.

## Σύγκριση με τις 30-11

Η διαφορά στα εργαλεία αλλαγής (50% → 100% κλήθηκε) δεν δείχνει καλύτερο μοντέλο. Στην πρώτη μέτρηση τα δεδομένα
δεν επέτρεπαν τις ενέργειες (ανύπαρκτες αιτήσεις, έργα που δεν ανήκαν στον λογαριασμό), οπότε ο assistant
σωστά δεν πρότεινε αλλαγή. Τα τωρινά δεδομένα του demo είναι πιο πλήρη. Η σύγκριση ισχύει μόνο για τα
εργαλεία ανάγνωσης, που ήταν 100% και τις δύο φορές.

## Όρια

- Δύο ερωτήσεις ανά εργαλείο και μία εκτέλεση: δεν μετριέται η διακύμανση.
- Τις ερωτήσεις τις έγραψε το Claude, όχι πραγματικοί χρήστες.
- Το αποτέλεσμα εξαρτάται από τα δεδομένα του :3020 εκείνης της στιγμής.

## Ανά εργαλείο

| Tool | Ρόλοι ερώτησης | Κλήθηκε | Πρώτο |
|---|---|---|---|
| `admin_overview` | ADMIN | 2/2 | 2/2 |
| `applications_to_my_projects` | CLIENT | 2/2 | 2/2 |
| `apply_to_project` | FREELANCER | 2/2 | 1/2 |
| `complete_project` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `decide_application` | CLIENT | 2/2 | 2/2 |
| `find_open_projects` | FREELANCER | 2/2 | 2/2 |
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
| `review_counterpart` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `review_project` | ADMIN | 2/2 | 1/2 |
| `search_freelancers` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `search_knowledge` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `send_project_message` | CLIENT, FREELANCER | 2/2 | 2/2 |
| `set_user_approval` | ADMIN | 2/2 | 2/2 |
| `update_report` | ADMIN | 2/2 | 2/2 |
| `whoami` | CLIENT, FREELANCER | 2/2 | 2/2 |
