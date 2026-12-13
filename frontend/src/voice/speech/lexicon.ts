/**
 * Pronunciation lexicon (§10). It changes only what is spoken, never the text on screen. The renderer runs it
 * after URLs and IDs are gone and before the segmenter, so the 120/400 limits count what is sent to TTS.
 */

/** A replacement of text[start, end) with `say`. Edits never overlap and come in text order. */
export type Edit = { start: number; end: number; say: string };

const NEUTER = [
  '',
  'ένα',
  'δύο',
  'τρία',
  'τέσσερα',
  'πέντε',
  'έξι',
  'επτά',
  'οκτώ',
  'εννέα',
  'δέκα',
  'έντεκα',
  'δώδεκα',
  'δεκατρία',
  'δεκατέσσερα',
  'δεκαπέντε',
  'δεκαέξι',
  'δεκαεπτά',
  'δεκαοκτώ',
  'δεκαεννέα',
];
const TENS = ['', '', 'είκοσι', 'τριάντα', 'σαράντα', 'πενήντα'];
const HOURS = ['', 'μία', 'δύο', 'τρεις', 'τέσσερις', 'πέντε', 'έξι', 'επτά', 'οκτώ', 'εννέα', 'δέκα', 'έντεκα', 'δώδεκα'];

function neuter(n: number): string {
  if (n < 20) return NEUTER[n];
  const ones = n % 10;
  return ones === 0 ? TENS[Math.floor(n / 10)] : `${TENS[Math.floor(n / 10)]} ${NEUTER[ones]}`;
}

function hour12(h: number): string {
  return HOURS[h % 12 === 0 ? 12 : h % 12];
}

function partOfDay(h: number): string {
  if (h <= 4) return 'τα ξημερώματα';
  if (h <= 11) return 'το πρωί';
  if (h <= 14) return 'το μεσημέρι';
  if (h <= 19) return 'το απόγευμα';
  return 'το βράδυ';
}

const BEFORE_HOUR: Record<number, string> = { 35: 'είκοσι πέντε', 40: 'είκοσι', 45: 'τέταρτο', 50: 'δέκα', 55: 'πέντε' };

/** 18:45 → «επτά παρά τέταρτο το απόγευμα». The part of the day comes from the hour as written. */
export function spokenTime(h: number, m: number): string | null {
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  if (h === 0 && m === 0) return 'δώδεκα τα μεσάνυχτα';
  let clock: string;
  if (m === 0) clock = hour12(h);
  else if (m === 15) clock = `${hour12(h)} και τέταρτο`;
  else if (m === 30) clock = `${hour12(h)} και μισή`;
  else if (BEFORE_HOUR[m]) clock = `${hour12(h + 1)} παρά ${BEFORE_HOUR[m]}`;
  else clock = `${hour12(h)} και ${neuter(m)}`;
  return `${clock} ${partOfDay(h)}`;
}

const ERGOHUB = /(?<![\p{L}\p{N}_])ergohub(?![\p{L}\p{N}_])/giu;
const TIME = /(?<![\d:.,])([01]?\d|2[0-3]):([0-5]\d)(?![\d:]|[.,]\d)/gu;
/** «στις»/«τις» right before a time, so that «στις 13:00» becomes «στη μία». */
const ARTICLE = /(?<![\p{L}\p{N}])([Σσ]?[Ττ])(ις|ΙΣ)\s+$/u;

export function lexiconEdits(text: string): Edit[] {
  const edits: Edit[] = [];
  for (const match of text.matchAll(ERGOHUB)) {
    edits.push({ start: match.index, end: match.index + match[0].length, say: 'Έργο Χαμπ' });
  }
  for (const match of text.matchAll(TIME)) {
    const say = spokenTime(Number(match[1]), Number(match[2]));
    if (!say) continue;
    if (say.startsWith('μία')) {
      const article = ARTICLE.exec(text.slice(0, match.index));
      if (article) {
        const start = article.index + article[1].length;
        edits.push({ start, end: start + 2, say: article[2] === 'ΙΣ' ? 'Η' : 'η' });
      }
    }
    edits.push({ start: match.index, end: match.index + match[0].length, say });
  }
  return edits.sort((a, b) => a.start - b.start);
}

export function applyEdits(text: string, edits: Edit[]): string {
  let out = '';
  let at = 0;
  for (const edit of edits) {
    out += text.slice(at, edit.start) + edit.say;
    at = edit.end;
  }
  return out + text.slice(at);
}

export function applyLexicon(text: string): string {
  return applyEdits(text, lexiconEdits(text));
}
