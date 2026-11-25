import { notificationText, FALLBACK_TEXT } from '../notificationText';

const base = { projectId: '7', projectTitle: 'Ιστοσελίδα εστιατορίου' };

describe('notificationText', () => {
    const cases = [
        ['USER_REGISTERED', { username: 'maria', role: 'FREELANCER' },
            'Νέα εγγραφή: ο χρήστης maria (freelancer) περιμένει έγκριση.'],
        ['USER_REGISTERED', { username: 'nikos', role: 'CLIENT' },
            'Νέα εγγραφή: ο χρήστης nikos (πελάτης) περιμένει έγκριση.'],
        ['ACCOUNT_APPROVED', {}, 'Ο λογαριασμός σας εγκρίθηκε.'],
        ['ACCOUNT_APPROVED', { reason: 'Επαληθεύτηκε η ταυτότητα' },
            'Ο λογαριασμός σας εγκρίθηκε. Αιτιολογία: Επαληθεύτηκε η ταυτότητα'],
        ['ACCOUNT_REVOKED', { reason: 'Παραβίαση όρων' },
            'Η έγκριση του λογαριασμού σας ανακλήθηκε. Αιτιολογία: Παραβίαση όρων'],
        ['PROJECT_SUBMITTED', { ...base, username: 'nikos' },
            'Νέο έργο προς έγκριση: «Ιστοσελίδα εστιατορίου» από τον χρήστη nikos.'],
        ['PROJECT_APPROVED', base, 'Το έργο «Ιστοσελίδα εστιατορίου» εγκρίθηκε.'],
        ['PROJECT_DENIED', { ...base, reason: 'Ελλιπής περιγραφή' },
            'Το έργο «Ιστοσελίδα εστιατορίου» απορρίφθηκε. Αιτιολογία: Ελλιπής περιγραφή'],
        ['APPLICATION_RECEIVED', { ...base, username: 'maria' },
            'Νέα αίτηση για το έργο «Ιστοσελίδα εστιατορίου» από τον χρήστη maria.'],
        ['APPLICATION_ACCEPTED', base,
            'Η αίτησή σας για το έργο «Ιστοσελίδα εστιατορίου» έγινε δεκτή.'],
        ['APPLICATION_REJECTED', base,
            'Η αίτησή σας για το έργο «Ιστοσελίδα εστιατορίου» απορρίφθηκε.'],
        ['PROJECT_COMPLETED', base, 'Το έργο «Ιστοσελίδα εστιατορίου» ολοκληρώθηκε.'],
        ['NEW_MESSAGE', { ...base, username: 'maria' },
            'Νέο μήνυμα από τον χρήστη maria στο έργο «Ιστοσελίδα εστιατορίου».'],
        ['REPORT_SUBMITTED', { ...base, username: 'nikos' },
            'Νέα αναφορά για το έργο «Ιστοσελίδα εστιατορίου» από τον χρήστη nikos.'],
        ['REPORT_STATUS_CHANGED', { ...base, status: 'RESOLVED' },
            'Η αναφορά σας για το έργο «Ιστοσελίδα εστιατορίου» άλλαξε κατάσταση: επιλύθηκε.'],
        ['REPORT_STATUS_CHANGED', { ...base, status: 'IN_REVIEW' },
            'Η αναφορά σας για το έργο «Ιστοσελίδα εστιατορίου» άλλαξε κατάσταση: σε εξέταση.'],
    ];

    it.each(cases)('%s renders the Greek text', (type, params, expected) => {
        expect(notificationText({ type, params })).toBe(expected);
    });

    it('unknownTypeReturnsFallback', () => {
        expect(notificationText({ type: 'SOMETHING_NEW', params: base })).toBe(FALLBACK_TEXT);
    });

    it('missingParamsReturnsFallback', () => {
        expect(notificationText({ type: 'PROJECT_APPROVED' })).toBe(FALLBACK_TEXT);
        expect(notificationText({ type: 'PROJECT_APPROVED', params: {} })).toBe(FALLBACK_TEXT);
        expect(notificationText(null)).toBe(FALLBACK_TEXT);
    });

    it('legacyNotificationWithEnglishMessageIsNotShown', () => {
        const text = notificationText({ type: 'NEW_MESSAGE', params: {}, message: 'New message from bob' });
        expect(text).toBe(FALLBACK_TEXT);
        expect(text).not.toContain('bob');
    });
});
