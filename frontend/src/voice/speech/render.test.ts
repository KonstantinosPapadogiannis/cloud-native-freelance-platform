import { describe, expect, it } from 'vitest';
import { SPEECH } from '../strings';
import { isIdentifier, renderSpeech, SPEECH_LIMIT, type SpokenSegment } from './render';

const FINAL = { citations: 0, final: true };
const said = (text: string, ctx = FINAL) =>
  renderSpeech(text, ctx)
    .segments.map((s) => s.say)
    .join(' ');

const A = 'Βρήκα τρία νέα projects που ταιριάζουν στο προφίλ σου.';
const B = 'Το πρώτο είναι ένα e-shop για τοπικό αρτοποιείο στη Λάρισα.';
const C = 'Θέλεις να σου στείλω τις λεπτομέρειες με μήνυμα;';

describe('renderSpeech: what is said', () => {
  it.each([
    [
      'only the text of a link',
      'Δες τη [σελίδα βοήθειας](https://ergohub.gr/help) για λεπτομέρειες.',
      'Δες τη σελίδα βοήθειας για λεπτομέρειες.',
    ],
    [
      'no bare URL, and no lexicon inside it',
      'Όλα τα έργα είναι στη σελίδα των έργων: https://www.ergohub.gr/projects?page=2.',
      'Όλα τα έργα είναι στη σελίδα των έργων.',
    ],
    [
      'no bare domain',
      'Μπορείς να τα δεις και από το ergohub.gr όποτε θέλεις.',
      'Μπορείς να τα δεις και από το όποτε θέλεις.',
    ],
    [
      'no path',
      'Οι ρυθμίσεις του λογαριασμού σου είναι στη διαδρομή (/settings/profile).',
      'Οι ρυθμίσεις του λογαριασμού σου είναι στη διαδρομή.',
    ],
    [
      'no email address',
      'Για οτιδήποτε άλλο γράψε στην ομάδα υποστήριξης (support@ergohub.gr).',
      'Για οτιδήποτε άλλο γράψε στην ομάδα υποστήριξης.',
    ],
    [
      'no clause ID or its parentheses',
      'Η επιστροφή χρημάτων γίνεται μέσα σε 14 ημέρες (REV-1.1).',
      'Η επιστροφή χρημάτων γίνεται μέσα σε 14 ημέρες.',
    ],
    [
      'no help ID, removed whole',
      'Οδηγίες για τη δημιουργία έργου θα βρεις στη βοήθεια (H-CLI-PRJ-1).',
      'Οδηγίες για τη δημιουργία έργου θα βρεις στη βοήθεια.',
    ],
    [
      'no list of IDs',
      'Η αγγελία χρειάζεται σαφή περιγραφή και προϋπολογισμό (LIST-4.1, H-ACC-SEC-1).',
      'Η αγγελία χρειάζεται σαφή περιγραφή και προϋπολογισμό.',
    ],
    [
      'no code span that looks like an identifier',
      'Το πεδίο `hourlyRate` δέχεται μόνο ακέραιους αριθμούς σε ευρώ.',
      'Το πεδίο δέχεται μόνο ακέραιους αριθμούς σε ευρώ.',
    ],
    [
      'a code span that is plain words',
      'Γράψε `Καλησπέρα σας` στην αρχή του πρώτου μηνύματος.',
      'Γράψε Καλησπέρα σας στην αρχή του πρώτου μηνύματος.',
    ],
    [
      'no emphasis marks',
      'Η **προθεσμία** για την _πρόταση_ λήγει *σήμερα* το απόγευμα.',
      'Η προθεσμία για την πρόταση λήγει σήμερα το απόγευμα.',
    ],
    [
      'no emoji',
      'Τέλεια δουλειά! 🎉👍🏽 Ο πελάτης ενέκρινε την παράδοση του έργου.',
      'Τέλεια δουλειά! Ο πελάτης ενέκρινε την παράδοση του έργου.',
    ],
    [
      'the lexicon',
      'Το ErgoHub θα σου στείλει υπενθύμιση στις 13:00.',
      'Το Έργο Χαμπ θα σου στείλει υπενθύμιση στη μία το μεσημέρι.',
    ],
    [
      'dates, amounts and percentages as written',
      'Η προκαταβολή είναι 1.200,50 € (30%) και πληρώνεται στις 3/2/2027.',
      'Η προκαταβολή είναι 1.200,50 € (30%) και πληρώνεται στις 3/2/2027.',
    ],
  ])('%s', (_rule, input, spoken) => {
    expect(said(input)).toBe(spoken);
  });

  it('reads markdown structure as plain sentences', () => {
    const text = [
      '## Επόμενα βήματα',
      '',
      '1. **Ανέβασε** μια φωτογραφία προφίλ',
      '2. Συμπλήρωσε τις [δεξιότητές σου](/settings/skills)',
      '- [ ] Όρισε ωριαία αμοιβή',
      '',
      '---',
      '',
      '> Χρειάζεται επιβεβαιωμένο email.',
    ].join('\n');
    expect(said(text)).toBe(
      'Επόμενα βήματα. Ανέβασε μια φωτογραφία προφίλ. Συμπλήρωσε τις δεξιότητές σου. ' +
        'Όρισε ωριαία αμοιβή. Χρειάζεται επιβεβαιωμένο email.',
    );
  });

  it('does not read code, and says so once', () => {
    const text = [
      'Για να τρέξεις το project τοπικά:',
      '```bash',
      'npm install',
      '```',
      'Μετά ξεκίνα τον server με την εντολή:',
      '~~~',
      'npm run dev',
      '~~~',
      'Μετά άνοιξε τον browser στη θύρα 5173.',
    ].join('\n');
    const { segments, notices } = renderSpeech(text, FINAL);
    expect(segments.map((s) => s.say).join(' ')).toBe(
      'Για να τρέξεις το project τοπικά: Μετά ξεκίνα τον server με την εντολή: ' +
        'Μετά άνοιξε τον browser στη θύρα 5173.',
    );
    expect(notices).toEqual([SPEECH.codeOnScreen]);
  });

  it('does not read tables, and says so once', () => {
    const text = [
      'Οι δύο πιο πρόσφατες προτάσεις για το έργο σου:',
      '',
      '| Freelancer | Τιμή |',
      '|---|---|',
      '| Μαρία Κ. | 450 € |',
      '| Νίκος Π. | 520 € |',
      '',
      'Πες μου ποια θέλεις να δεις πρώτη.',
    ].join('\n');
    const { segments, notices } = renderSpeech(text, FINAL);
    expect(segments.map((s) => s.say).join(' ')).toBe(
      'Οι δύο πιο πρόσφατες προτάσεις για το έργο σου: Πες μου ποια θέλεις να δεις πρώτη.',
    );
    expect(notices).toEqual([SPEECH.tableOnScreen]);
  });

  it('reads code that is still open at the end of a final answer as code', () => {
    const { segments, notices } = renderSpeech(`${A}\n\`\`\`ts\nconst total = 1;`, FINAL);
    expect(segments.map((s) => s.say)).toEqual([A]);
    expect(notices).toEqual([SPEECH.codeOnScreen]);
  });

  it('says that sources are on screen when the answer has citations', () => {
    expect(renderSpeech(A, { citations: 2, final: true }).notices).toEqual([SPEECH.sourcesOnScreen]);
  });

  it('says nothing for an empty answer', () => {
    expect(renderSpeech('', FINAL)).toEqual({ segments: [], notices: [] });
    expect(renderSpeech('```\ncode\n```', FINAL)).toEqual({ segments: [], notices: [SPEECH.codeOnScreen] });
  });
});

describe('renderSpeech: limit', () => {
  const sentences = Array.from(
    { length: 30 },
    (_, i) => `Η πρόταση ${i + 1} περιγράφει ένα βήμα της διαδικασίας με αρκετή λεπτομέρεια.`,
  );
  const long = sentences.join(' ');

  it(`speaks at most ${SPEECH_LIMIT} characters and says the rest is on screen`, () => {
    const { segments, notices } = renderSpeech(`${long}\n\n\`\`\`\nnpm test\n\`\`\``, {
      citations: 1,
      final: true,
    });
    const total = segments.reduce((sum, s) => sum + s.say.length, 0);
    expect(total).toBeLessThanOrEqual(SPEECH_LIMIT);
    expect(total).toBeGreaterThan(SPEECH_LIMIT - 400);
    expect(long.startsWith(segments.map((s) => s.say).join(' '))).toBe(true);
    expect(notices).toEqual([SPEECH.restOnScreen, SPEECH.sourcesOnScreen]);
  });
});

describe('renderSpeech: while the answer streams', () => {
  it('holds back the last segment and every notice', () => {
    const { segments, notices } = renderSpeech(`${A} ${B} ${C}`, { citations: 1, final: false });
    expect(segments.map((s) => s.say)).toEqual([A, B]);
    expect(notices).toEqual([]);
  });

  it('stops before code that is still open', () => {
    const text = `${A} ${B}\n\`\`\`ts\nconst total = 1;\n${C}`;
    expect(renderSpeech(text, { citations: 0, final: false }).segments.map((s) => s.say)).toEqual([A]);
  });
});

describe('renderSpeech: spans', () => {
  it('maps each segment to the text it came from, without gaps', () => {
    const text = `${A} ${B} ${C}`;
    const afterB = text.indexOf(B) + B.length;
    expect(renderSpeech(text, FINAL).segments).toEqual([
      { say: A, from: 0, to: A.length },
      { say: B, from: A.length, to: afterB },
      { say: C, from: afterB, to: text.length },
    ]);
  });

  it('gives what is not said to the segment after it', () => {
    const text = `${A}\n\n| Τιμή |\n|---|\n| 450 € |\n\n${B} \`hourlyRate\``;
    const [first, second] = renderSpeech(text, FINAL).segments;
    expect(first).toEqual({ say: A, from: 0, to: A.length });
    expect(second).toEqual({ say: B, from: A.length, to: text.indexOf(B) + B.length });
  });

  it('covers the written form of what the lexicon changed', () => {
    const text = 'Στο ErgoHub η πληρωμή γίνεται στις 18:45.';
    const [only] = renderSpeech(text, FINAL).segments;
    expect(only).toEqual({
      say: 'Στο Έργο Χαμπ η πληρωμή γίνεται στις επτά παρά τέταρτο το απόγευμα.',
      from: 0,
      to: text.length,
    });
  });

  it('starts the first span at 0 even when the answer opens with something unspoken', () => {
    const text = `\`\`\`\nnpm test\n\`\`\`\n${A}`;
    expect(renderSpeech(text, FINAL).segments).toEqual([{ say: A, from: 0, to: text.length }]);
  });
});

describe('isIdentifier', () => {
  it.each([
    'hourlyRate',
    'user_id',
    'H-CLI-PRJ-1',
    'REV-1.1',
    'a3f1c2d4-5b6e-4f70-8a9b-0c1d2e3f4a5b',
    'abc123',
    'support@ergohub.gr',
    'src/voice/flag.ts',
    'localhost:8080',
    'project-draft-v-two',
  ])('%s is an identifier', (value) => {
    expect(isIdentifier(value)).toBe(true);
  });

  it.each([
    'Γιώργος Αντωνίου',
    '1.200,50',
    '3/2/2027',
    '18:45',
    '15%',
    'React',
    'TypeScript',
    'ErgoHub',
    'front-end',
    'true',
    '',
  ])('%s is not an identifier', (value) => {
    expect(isIdentifier(value)).toBe(false);
  });
});

/* Property tests over generated answers (§13), with a fixed seed so a failure always reproduces. */

function random(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  const pick = <T,>(items: readonly T[]) => items[int(0, items.length - 1)];
  return { int, pick };
}

const WORDS = [
  'έργο',
  'πελάτης',
  'προθεσμία',
  'πρόταση',
  'αμοιβή',
  'προφίλ',
  'μήνυμα',
  'παράδοση',
  'σελίδα',
  'αγγελία',
  'πληρωμή',
  'κριτική',
  'φωτογραφία',
  'δεξιότητα',
  'συνεργάτης',
  'portfolio',
  'project',
  'React',
  'Λάρισα',
  '450',
  '4,8',
  '12/3/2027',
];

type Rng = ReturnType<typeof random>;

function words(r: Rng, min: number, max: number): string {
  return Array.from({ length: r.int(min, max) }, () => r.pick(WORDS)).join(' ');
}

function sentence(r: Rng): string {
  const body = words(r, 3, 14);
  return `${body[0].toUpperCase()}${body.slice(1)}${r.pick(['.', '.', '!', ';', '?', '…'])}`;
}

function part(r: Rng): string {
  switch (r.int(0, 11)) {
    case 0:
      return `## ${words(r, 1, 4)}`;
    case 1:
      return `- ${sentence(r)}`;
    case 2:
      return `${r.int(1, 9)}. ${sentence(r)}`;
    case 3:
      return `\`\`\`js\nconst ${r.pick(['a', 'b'])} = ${r.int(1, 99)};\n\`\`\``;
    case 4:
      return `| ${words(r, 1, 2)} | ${words(r, 1, 2)} |\n|---|---|\n| ${words(r, 1, 3)} | ${r.int(1, 999)} € |`;
    case 5:
      return `${sentence(r)} Δες [${words(r, 1, 3)}](https://example.gr/${r.int(1, 99)}) εδώ.`;
    case 6:
      return `${sentence(r).slice(0, -1)} (${r.pick(['H-ACC-SEC-1', 'REV-1.1', 'LIST-4.1, H-CLI-PRJ-1'])}).`;
    case 7:
      return `Η **${words(r, 1, 2)}** και το \`hourlyRate\` ${words(r, 2, 6)}.`;
    case 8:
      return `${sentence(r)} ${r.pick(['🎉', '👍🏽', '✅'])} ${sentence(r)}`;
    case 9:
      return `> ${sentence(r)}`;
    case 10:
      return `${sentence(r)} https://www.example.gr/${r.int(1, 99)}/a ${sentence(r)}`;
    default:
      return Array.from({ length: r.int(1, 5) }, () => sentence(r)).join(' ');
  }
}

function answer(r: Rng): string {
  return Array.from({ length: r.int(1, 12) }, () => part(r))
    .map((p, i) => (i === 0 ? p : `${r.pick(['\n', '\n\n', ' '])}${p}`))
    .join('');
}

/** Every word that is said is found in `source`, in the same order. */
function inOrder(said: string, source: string): boolean {
  let at = 0;
  for (const word of said.match(/\p{L}+|\p{N}+/gu) ?? []) {
    const found = source.indexOf(word, at);
    if (found < 0) return false;
    at = found + word.length;
  }
  return true;
}

const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);

describe('renderSpeech: properties', () => {
  it('says things in the order they appear on screen', () => {
    for (const seed of SEEDS) {
      const text = answer(random(seed));
      const spoken = said(text);
      expect(inOrder(spoken, text), `seed ${seed}`).toBe(true);
    }
  });

  it('gives each segment a span that starts at 0, follows the previous one and holds what it says', () => {
    for (const seed of SEEDS) {
      const text = answer(random(seed));
      const segments: SpokenSegment[] = renderSpeech(text, FINAL).segments;
      segments.forEach((s, i) => {
        expect(s.from, `seed ${seed}`).toBe(i === 0 ? 0 : segments[i - 1].to);
        expect(s.to, `seed ${seed}`).toBeGreaterThanOrEqual(s.from);
        expect(s.to, `seed ${seed}`).toBeLessThanOrEqual(text.length);
        expect(inOrder(s.say, text.slice(s.from, s.to)), `seed ${seed}`).toBe(true);
      });
    }
  });

  it('never takes back a segment while the answer streams', () => {
    for (const seed of SEEDS) {
      const r = random(seed);
      const text = answer(r);
      const done = renderSpeech(text, FINAL).segments;
      for (let k = 0; k < 6; k++) {
        let cut = r.int(0, text.length);
        if (text.charCodeAt(cut) >= 0xdc00 && text.charCodeAt(cut) <= 0xdfff) cut -= 1;
        const partial = renderSpeech(text.slice(0, cut), { citations: 0, final: false }).segments;
        expect(partial, `seed ${seed}, cut ${cut}`).toEqual(done.slice(0, partial.length));
      }
    }
  });
});
