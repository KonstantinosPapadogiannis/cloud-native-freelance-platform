import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Markdown } from '@/components/assistant/Markdown';
import { renderSpeech } from '../speech/render';
import { mapWords } from './textMap';

/** The message exactly as MessageList shows it, with the words found in it. */
function words(source: string) {
  const { container } = render(<Markdown>{source}</Markdown>);
  const root = container.querySelector('.assistant-md')!;
  return mapWords(root, source).map((w) => ({ text: w.node.data.slice(w.start, w.end), at: w.at }));
}

const SAMPLES: Record<string, string> = {
  plain: 'Έχεις δύο αιτήσεις σε αναμονή. Η πρώτη λήγει αύριο, στις 18:45.',
  marks: 'Το **έργο σου** είναι _ανοιχτό_ και ~~κλειστό~~ διαθέσιμο· δες το `status`.',
  list: 'Βρήκα τρία:\n\n- **Landing page** για καφεκοπτείο\n- Κατάλογος\n  - με εσοχή\n\n1. Πρώτα\n2. Μετά',
  link: 'Δες [τους όρους](https://ergohub.example/oroi?dose=1) και μετά τους όρους ξανά.',
  cells: 'Οι προσφορές:\n\n| Έργο | Ποσό |\n|---|---:|\n| Site | 1.150 € |\n| App | 900 € |\n\nΗ πρώτη είναι μεγαλύτερη.',
  code: 'Τρέξε:\n\n```sh\nnpm run build\n```\n\nΚαι μετά npm run test.',
  heading: '## Τι αλλάζει\n\n> Μια παράθεση με το ίδιο τι αλλάζει.\n\n---\n\nΤέλος.',
  repeated: 'ναι ναι **ναι** ναι `ναι` ναι',
};

describe('mapWords', () => {
  it.each(Object.entries(SAMPLES))('finds every word of the screen in the source: %s', (_, source) => {
    const found = words(source);
    expect(found.length).toBeGreaterThan(3);
    for (const [i, w] of found.entries()) {
      expect(source.startsWith(w.text, w.at), `${w.text} at ${w.at}`).toBe(true);
      if (i) expect(w.at).toBeGreaterThanOrEqual(found[i - 1].at + found[i - 1].text.length);
    }
  });

  it.each(Object.entries(SAMPLES))('splits the words among the spoken pieces, in order: %s', (_, source) => {
    const found = words(source);
    const { segments } = renderSpeech(source, { citations: 0, final: true });
    const end = segments[segments.length - 1].to;
    const inPieces = segments.map((s) => found.filter((w) => w.at >= s.from && w.at < s.to).length);
    expect(inPieces.every((n) => n > 0)).toBe(true);
    expect(inPieces.reduce((a, b) => a + b, 0)).toBe(found.filter((w) => w.at < end).length);
  });

  it('goes on after text that the screen writes differently', () => {
    // Escapes and entities: the screen has characters the source does not have in that form.
    const source = 'Τιμή 5 \\* 3 &amp; μετά τέλος.';
    const found = words(source);
    expect(found.map((w) => w.text)).toEqual(['Τιμή', '5', '*', '3', '&', 'μετά', 'τέλος.']);
    expect(source.startsWith('τέλος.', found[6].at)).toBe(true);
  });

  it('does not jump ahead to a far copy of a word it cannot find', () => {
    const source = `Αρχή a\\_b και ${'γέμισμα '.repeat(60)}a_b τέλος`;
    const found = words(source);
    const and = found.find((w) => w.text === 'και')!;
    expect(and.at).toBe(source.indexOf('και'));
  });

  it('puts words that are not in the source yet at its end', () => {
    const { container } = render(<Markdown>{'Ένα δύο τρία'}</Markdown>);
    const found = mapWords(container.querySelector('.assistant-md')!, 'Ένα');
    expect(found.map((w) => w.at)).toEqual([0, 3, 3]);
  });
});
