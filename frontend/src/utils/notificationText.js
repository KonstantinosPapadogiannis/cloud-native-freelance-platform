export const FALLBACK_TEXT = 'Έχετε μια νέα ειδοποίηση.';

const ROLES = { CLIENT: 'πελάτης', FREELANCER: 'freelancer', ADMIN: 'διαχειριστής' };
const REPORT_STATUSES = {
    PENDING: 'σε αναμονή',
    IN_REVIEW: 'σε εξέταση',
    RESOLVED: 'επιλύθηκε',
    DISMISSED: 'απορρίφθηκε',
};

const withReason = (text, p) => (p.reason ? `${text} Αιτιολογία: ${p.reason}` : text);
const title = (p) => `«${p.projectTitle}»`;

// Each template receives the params map; required keys are listed so that a
// legacy or malformed row falls back instead of printing "undefined".
const TEMPLATES = {
    USER_REGISTERED: [['username'], (p) =>
        `Νέα εγγραφή: ο χρήστης ${p.username} (${ROLES[p.role] || p.role || 'χρήστης'}) περιμένει έγκριση.`],
    ACCOUNT_APPROVED: [[], (p) => withReason('Ο λογαριασμός σας εγκρίθηκε.', p)],
    ACCOUNT_REVOKED: [[], (p) => withReason('Η έγκριση του λογαριασμού σας ανακλήθηκε.', p)],
    PROJECT_SUBMITTED: [['projectTitle', 'username'], (p) =>
        `Νέο έργο προς έγκριση: ${title(p)} από τον χρήστη ${p.username}.`],
    PROJECT_APPROVED: [['projectTitle'], (p) => `Το έργο ${title(p)} εγκρίθηκε.`],
    PROJECT_DENIED: [['projectTitle'], (p) => withReason(`Το έργο ${title(p)} απορρίφθηκε.`, p)],
    APPLICATION_RECEIVED: [['projectTitle', 'username'], (p) =>
        `Νέα αίτηση για το έργο ${title(p)} από τον χρήστη ${p.username}.`],
    APPLICATION_ACCEPTED: [['projectTitle'], (p) =>
        `Η αίτησή σας για το έργο ${title(p)} έγινε δεκτή.`],
    APPLICATION_REJECTED: [['projectTitle'], (p) =>
        `Η αίτησή σας για το έργο ${title(p)} απορρίφθηκε.`],
    PROJECT_COMPLETED: [['projectTitle'], (p) => `Το έργο ${title(p)} ολοκληρώθηκε.`],
    NEW_MESSAGE: [['projectTitle', 'username'], (p) =>
        `Νέο μήνυμα από τον χρήστη ${p.username} στο έργο ${title(p)}.`],
    REPORT_SUBMITTED: [['projectTitle', 'username'], (p) =>
        `Νέα αναφορά για το έργο ${title(p)} από τον χρήστη ${p.username}.`],
    REPORT_STATUS_CHANGED: [['projectTitle', 'status'], (p) =>
        `Η αναφορά σας για το έργο ${title(p)} άλλαξε κατάσταση: ${REPORT_STATUSES[p.status] || p.status}.`],
};

export function notificationText(notification) {
    const template = notification && TEMPLATES[notification.type];
    if (!template) return FALLBACK_TEXT;
    const params = notification.params;
    if (!params || typeof params !== 'object') return FALLBACK_TEXT;
    const [required, render] = template;
    if (required.some((key) => !params[key])) return FALLBACK_TEXT;
    return render(params);
}
