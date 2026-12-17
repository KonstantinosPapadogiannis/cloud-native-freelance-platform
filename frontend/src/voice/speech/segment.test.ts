import { describe, expect, it } from 'vitest';
import { segment, segmentRanges } from './segment';

const A = 'Βρήκα τρία νέα projects που ταιριάζουν στο προφίλ σου.';
const B = 'Το πρώτο είναι ένα e-shop για τοπικό αρτοποιείο!';
const C = 'Θέλεις να σου στείλω τις λεπτομέρειες με μήνυμα;';
const LONG_FIRST =
  'Για να ολοκληρώσεις την εγγραφή σου στην πλατφόρμα, ανέβασε μια φωτογραφία προφίλ, ' +
  'συμπλήρωσε τις δεξιότητές σου, πρόσθεσε δύο έργα στο portfolio και όρισε την ωριαία αμοιβή σου.';

function checkRanges(text: string, first: boolean) {
  const ranges = segmentRanges(text, { first });
  let previousEnd = 0;
  for (const [start, end] of ranges) {
    expect(start).toBeGreaterThanOrEqual(previousEnd);
    expect(end).toBeGreaterThan(start);
    const slice = text.slice(start, end);
    expect(slice).toBe(slice.trim());
    previousEnd = end;
  }
  expect(segment(text, { first })).toEqual(ranges.map(([s, e]) => text.slice(s, e)));
  return ranges;
}

describe('segment', () => {
  it('splits at . ! ; and ?', () => {
    expect(segment(`${A} ${B} ${C} Πες μου αν σε ενδιαφέρει κάποιο?`, { first: true })).toEqual([
      A,
      B,
      C,
      'Πες μου αν σε ενδιαφέρει κάποιο?',
    ]);
  });

  it('keeps decimals, dates and times inside the sentence', () => {
    const one = 'Η βαθμολογία σου είναι 4.8 στα πέντε, πάνω από τον μέσο όρο της κατηγορίας.';
    const two = 'Η προθεσμία είναι στις 3.2.2027 και ώρα 18:45, με ποσό 1.200,50 ευρώ.';
    expect(segment(`${one} ${two}`, { first: true })).toEqual([one, two]);
  });

  it('does not split after abbreviations or before a word in small letters', () => {
    const one = 'Δες π.χ. το προφίλ της Μαρίας για να πάρεις ιδέες για το δικό σου.';
    const two = 'Μίλησε και με τον κ. Παπαδόπουλο για την τελική τιμή του έργου.';
    const three = 'Η αμοιβή είναι 500 ευρώ, δηλ. πληρώνεται μετά την παράδοση. και όχι πριν.';
    expect(segment(`${one} ${two} ${three}`, { first: true })).toEqual([one, two, three]);
  });

  it('splits at line breaks', () => {
    const text = 'Πρώτο βήμα: ανέβασε το portfolio σου\nΔεύτερο βήμα: συμπλήρωσε τις δεξιότητές σου';
    expect(segment(text, { first: true })).toEqual([
      'Πρώτο βήμα: ανέβασε το portfolio σου',
      'Δεύτερο βήμα: συμπλήρωσε τις δεξιότητές σου',
    ]);
  });

  it('keeps closing quotes with the sentence they end', () => {
    const one = 'Ο πελάτης έγραψε «Ξεκινάμε τη Δευτέρα με το πρώτο κομμάτι.»';
    const two = 'Θα σου στείλει και το συμβόλαιο μέσα στη σημερινή μέρα.';
    expect(segment(`${one} ${two}`, { first: true })).toEqual([one, two]);
  });

  it('joins a sentence under 25 characters with the next one', () => {
    expect(segment(`Γεια σου! ${A}`, { first: true })).toEqual([`Γεια σου! ${A}`]);
    expect(segment(`Εντάξει. Καλά. ${A} ${B}`, { first: true })).toEqual([`Εντάξει. Καλά. ${A}`, B]);
  });

  it('keeps a short last sentence on its own', () => {
    expect(segment(`${A} Ευχαριστώ!`, { first: true })).toEqual([A, 'Ευχαριστώ!']);
  });

  it('cuts the first segment at 120 characters, at a comma when there is one', () => {
    const ranges = checkRanges(LONG_FIRST, true);
    const parts = ranges.map(([s, e]) => LONG_FIRST.slice(s, e));
    expect(parts).toHaveLength(2);
    expect(parts[0].length).toBeLessThanOrEqual(120);
    expect(parts[0].endsWith(',')).toBe(true);
    expect(parts.join(' ')).toBe(LONG_FIRST);
  });

  it('allows 400 characters when the segment is not the first of the answer', () => {
    expect(segment(LONG_FIRST, { first: false })).toEqual([LONG_FIRST]);
  });

  it('cuts any later segment at 400 characters', () => {
    const clause = 'πρόσθεσε ένα ακόμα έργο στο portfolio σου με περιγραφή και εικόνες';
    const body = Array.from({ length: 9 }, () => clause).join(', ');
    const long = `${A} Π${body.slice(1)}.`;
    const parts = segment(long, { first: true });
    expect(parts[0]).toBe(A);
    expect(parts.length).toBeGreaterThan(2);
    for (const part of parts.slice(1)) expect(part.length).toBeLessThanOrEqual(400);
    checkRanges(long, true);
  });

  it('cuts a run without spaces at the limit', () => {
    const run = 'α'.repeat(130);
    expect(segment(run, { first: true })).toEqual(['α'.repeat(120), 'α'.repeat(10)]);
  });

  it('returns nothing for empty text', () => {
    expect(segment('', { first: true })).toEqual([]);
    expect(segment('  \n ', { first: true })).toEqual([]);
  });

  it('returns trimmed, ordered, non-overlapping slices', () => {
    checkRanges(`  ${A}   ${B}\n\n${C}  `, true);
  });
});
