"""Greek, user-facing titles for MCP tools (shown in the tool activity chips)."""

from __future__ import annotations

TITLES: dict[str, str] = {
    "whoami": "Ελέγχω τον λογαριασμό σου…",
    "list_notifications": "Φορτώνω τις ειδοποιήσεις σου…",
    "mark_all_notifications_read": "Σημειώνω τις ειδοποιήσεις ως αναγνωσμένες…",
    "get_project": "Ανοίγω το project…",
    "read_project_chat": "Διαβάζω τη συνομιλία του project…",
    "send_project_message": "Στέλνω μήνυμα στο project…",
    "list_conversations": "Φορτώνω τις συνομιλίες σου…",
    "review_counterpart": "Καταχωρώ την αξιολόγηση…",
    "project_reviews": "Φορτώνω τις αξιολογήσεις του project…",
    "my_reviews": "Φορτώνω τις αξιολογήσεις σου…",
    "admin_overview": "Φορτώνω την επισκόπηση της πλατφόρμας…",
    "list_users": "Φορτώνω τη λίστα χρηστών…",
    "set_user_approval": "Ενημερώνω την έγκριση χρήστη…",
    "list_all_projects": "Φορτώνω όλα τα projects…",
    "review_project": "Εξετάζω το project…",
    "list_reports": "Φορτώνω τις αναφορές…",
    "update_report": "Ενημερώνω την αναφορά…",
    "my_projects": "Φορτώνω τα projects σου…",
    "post_project": "Δημοσιεύω το project…",
    "applications_to_my_projects": "Φορτώνω τις αιτήσεις στα projects σου…",
    "decide_application": "Επεξεργάζομαι την αίτηση…",
    "search_freelancers": "Ψάχνω freelancers…",
    "find_open_projects": "Ψάχνω ανοιχτά projects…",
    "apply_to_project": "Υποβάλλω αίτηση στο project…",
    "my_applications": "Φορτώνω τις αιτήσεις σου…",
    "my_assigned_projects": "Φορτώνω τα projects που σου έχουν ανατεθεί…",
    "complete_project": "Ολοκληρώνω το project…",
    "search_knowledge": "Ψάχνω στα κείμενα του ErgoHub…",
    "get_policy": "Διαβάζω το κείμενο της πολιτικής…",
    "explain_availability": "Ελέγχω γιατί μια ενέργεια δεν είναι διαθέσιμη…",
    "my_assistant_actions": "Διαβάζω το ιστορικό ενεργειών…",
}

# Labels for write-tool parameters on the confirmation card; unknown keys are shown as-is.
PARAM_LABELS: dict[str, str] = {
    "title": "Τίτλος",
    "description": "Περιγραφή",
    "budget": "Προϋπολογισμός",
    "deadline": "Προθεσμία",
    "application_id": "Κωδικός αίτησης",
    "freelancer": "Freelancer",
    "project_id": "Κωδικός project",
    "report_id": "Κωδικός αναφοράς",
    "decision": "Απόφαση",
    "cover_letter": "Συνοδευτική επιστολή",
    "content": "Μήνυμα",
    "rating": "Βαθμολογία",
    "comment": "Σχόλιο",
    "username": "Χρήστης",
    "approved": "Έγκριση",
    "reason": "Αιτιολογία",
    "status": "Κατάσταση",
    "admin_response": "Εσωτερική σημείωση (δεν τη βλέπει ο αναφέρων)",
    "reporter_reply": "Απάντηση προς τον αναφέροντα",
}

# Noun phrases for the confirmation card (the action has not happened yet).
CARD_TITLES: dict[str, str] = {
    "mark_all_notifications_read": "Σήμανση ειδοποιήσεων ως αναγνωσμένων",
    "send_project_message": "Αποστολή μηνύματος στο project",
    "review_counterpart": "Αξιολόγηση συνεργάτη",
    "set_user_approval": "Αλλαγή έγκρισης χρήστη",
    "review_project": "Απόφαση για project",
    "update_report": "Ενημέρωση αναφοράς",
    "post_project": "Δημοσίευση project",
    "decide_application": "Απόφαση για αίτηση",
    "apply_to_project": "Αίτηση στο project",
    "complete_project": "Ολοκλήρωση project",
}

# Greek words for enumerated parameter values on the card.
VALUE_LABELS: dict[str, dict[str, str]] = {
    "decision": {"approve": "Έγκριση", "deny": "Απόρριψη", "accept": "Αποδοχή", "reject": "Απόρριψη"},
    # same wording as the report statuses in the UI
    "status": {
        "PENDING": "Σε αναμονή",
        "IN_REVIEW": "Υπό εξέταση",
        "RESOLVED": "Επιλύθηκε",
        "DISMISSED": "Απορρίφθηκε",
    },
}

KNOWN_TOOLS: tuple[str, ...] = tuple(TITLES)

_FALLBACK = "Εκτελώ ενέργεια…"


def title_for(tool: str) -> str:
    return TITLES.get(tool, _FALLBACK)


def param_label(key: str) -> str:
    return PARAM_LABELS.get(key, key)


def card_title_for(tool: str) -> str:
    return CARD_TITLES.get(tool, "Ενέργεια προς έγκριση")


def value_label(key: str, value: str) -> str:
    return VALUE_LABELS.get(key, {}).get(value, value)
