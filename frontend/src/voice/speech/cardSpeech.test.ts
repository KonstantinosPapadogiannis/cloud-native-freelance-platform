import { describe, expect, it } from 'vitest';
import { SPEECH } from '../strings';
import { cardSpeech, type Card } from './cardSpeech';

function card(title: string, params: Array<[string, string]>): Card {
  return {
    id: 'pa-1',
    tool: 'admin_set_user_approval',
    title,
    params: params.map(([label, value]) => ({ label, value })),
    expiresAt: '2026-12-14T10:00:00Z',
    messageId: 'msg-1',
    status: 'PENDING',
  };
}

describe('cardSpeech', () => {
  it('reads the example of §6', () => {
    expect(
      cardSpeech(
        card('Αλλαγή έγκρισης χρήστη', [
          ['Χρήστης', 'Γιώργος Αντωνίου'],
          ['Έγκριση', 'true'],
        ]),
      ),
    ).toBe(
      'Χρειάζεται επιβεβαίωση: αλλαγή έγκρισης χρήστη. Χρήστης: Γιώργος Αντωνίου. Έγκριση: ναι. ' +
        'Για να γίνει, πάτησε «Επιβεβαίωση» στην κάρτα.',
    );
  });

  it('says όχι for false', () => {
    expect(cardSpeech(card('Αλλαγή έγκρισης χρήστη', [['Έγκριση', 'FALSE']]))).toBe(
      `${SPEECH.cardIntro} αλλαγή έγκρισης χρήστη. Έγκριση: όχι. ${SPEECH.cardClose}`,
    );
  });

  it.each([
    ['a label that starts with Κωδικός', ['Κωδικός χρήστη', 'Μαρία Κ.'] as [string, string]],
    ['a label that starts with κωδικός, any case or accent', ['ΚΩΔΙΚΟΣ ΕΡΓΟΥ', 'Ιστοσελίδα'] as [string, string]],
    ['a value over 120 characters', ['Περιγραφή', 'Νέο e-shop για αρτοποιείο. '.repeat(5)] as [string, string]],
    ['a value that looks like an identifier', ['Αναγνωριστικό', 'a3f1c2d4-5b6e-4f70-8a9b-0c1d2e3f4a5b'] as [string, string]],
  ])('leaves out %s and asks to check the card', (_case, param) => {
    expect(cardSpeech(card('Διαγραφή αγγελίας', [['Αγγελία', 'Ιστοσελίδα αρτοποιείου'], param]))).toBe(
      `${SPEECH.cardIntro} διαγραφή αγγελίας. Αγγελία: Ιστοσελίδα αρτοποιείου. ${SPEECH.cardCloseCheck}`,
    );
  });

  it('reads at most three pairs and asks to check the card for the rest', () => {
    const text = cardSpeech(
      card('Νέα αγγελία', [
        ['Τίτλος', 'Ιστοσελίδα αρτοποιείου'],
        ['Κατηγορία', 'Ανάπτυξη ιστοσελίδων'],
        ['Προϋπολογισμός', '1.200 €'],
        ['Προθεσμία', '3/2/2027'],
      ]),
    );
    expect(text).toBe(
      `${SPEECH.cardIntro} νέα αγγελία. Τίτλος: Ιστοσελίδα αρτοποιείου. Κατηγορία: Ανάπτυξη ιστοσελίδων. ` +
        `Προϋπολογισμός: 1.200 €. ${SPEECH.cardCloseCheck}`,
    );
  });

  it('skips an empty value without asking to check the card', () => {
    expect(cardSpeech(card('Διαγραφή αγγελίας', [['Αγγελία', 'Ιστοσελίδα'], ['Σημείωση', '  ']]))).toBe(
      `${SPEECH.cardIntro} διαγραφή αγγελίας. Αγγελία: Ιστοσελίδα. ${SPEECH.cardClose}`,
    );
  });

  it('keeps an acronym at the start of the title and does not double the full stop', () => {
    expect(cardSpeech(card('ΦΠΑ τιμολογίου.', [['Κατάσταση', 'Εκδόθηκε.'], ['Ποσό:', '24%']]))).toBe(
      `${SPEECH.cardIntro} ΦΠΑ τιμολογίου. Κατάσταση: Εκδόθηκε. Ποσό: 24%. ${SPEECH.cardClose}`,
    );
  });

  it('applies the lexicon', () => {
    expect(cardSpeech(card('Υπενθύμιση ErgoHub', [['Ώρα', '13:00']]))).toBe(
      `${SPEECH.cardIntro} υπενθύμιση Έργο Χαμπ. Ώρα: μία το μεσημέρι. ${SPEECH.cardClose}`,
    );
  });
});
