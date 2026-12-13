import { describe, expect, it } from 'vitest';
import { SPEECH } from '../strings';
import { gate, gateNotice, type Transcript } from './transcriptGate';

const heard = (text: string, extra: Partial<Transcript> = {}): Transcript => ({
  text,
  reconnected: false,
  truncated: false,
  ...extra,
});

describe('gate', () => {
  it.each(['', '   ', 'εεε', 'Μμμ...', 'εεε μμμ', 'Εμ;', 'χμμ', 'uh, um'])('drops %j', (text) => {
    expect(gate(heard(text), { pending: false })).toBe('drop');
    expect(gate(heard(text), { pending: true })).toBe('drop');
    expect(gate(heard(text, { error: 'stt_closed' }), { pending: false })).toBe('drop');
  });

  it.each([
    'ναι',
    'Ναι.',
    'οκ',
    'ΟΚ!',
    'εντάξει',
    'σωστά',
    'επιβεβαιώνω',
    'προχώρα',
    "κάν' το",
    'Κάν’ το!',
    'όχι',
    'Άκυρο.',
    'ακύρωσε',
    'ναι, προχώρα',
    'ναι ναι ναι',
  ])('never sends a bare %j while a card waits', (text) => {
    expect(gate(heard(text), { pending: true })).toBe('confirm-hint');
    expect(gate(heard(text, { truncated: true }), { pending: true })).toBe('confirm-hint');
  });

  it('sends a bare yes when no card waits', () => {
    expect(gate(heard('Ναι.'), { pending: false })).toBe('send');
  });

  it('sends a real sentence that starts with a refusal while a card waits', () => {
    expect(gate(heard('Όχι, δείξε μου πρώτα το προφίλ του'), { pending: true })).toBe('send');
  });

  it('sends more than three words even when they all agree', () => {
    expect(gate(heard('ναι ναι ναι ναι'), { pending: true })).toBe('send');
  });

  it.each([
    ['fewer than two letters', heard('Β')],
    ['no letters at all', heard('5')],
    ['a cut-off transcript', heard('Δείξε μου τα νέα έργα στη', { truncated: true })],
    ['a reconnect with replay', heard('Δείξε μου τα νέα έργα', { reconnected: true })],
    ['an STT error midway', heard('Δείξε μου τα νέα', { error: 'stt_closed' })],
  ])('sends %s to the composer for review', (_case, transcript) => {
    expect(gate(transcript, { pending: false })).toBe('review');
  });

  it('sends a clear question', () => {
    expect(gate(heard('Δείξε μου τα νέα έργα στη Λάρισα'), { pending: false })).toBe('send');
    expect(gate(heard('Δείξε μου τα νέα έργα στη Λάρισα'), { pending: true })).toBe('send');
  });
});

describe('gateNotice', () => {
  it('says what happened for every verdict but send', () => {
    expect(gateNotice('drop')).toBe(SPEECH.notHeard);
    expect(gateNotice('review')).toBe(SPEECH.unsure);
    expect(gateNotice('confirm-hint')).toBe(SPEECH.confirmByButton);
    expect(gateNotice('send')).toBeNull();
  });
});
