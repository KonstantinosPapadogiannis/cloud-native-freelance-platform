/**
 * Splits spoken text into TTS requests (§10): Greek sentence bounds, first segment ≤120 characters so the
 * first sound comes early, later ones ≤400, and sentences under 25 characters joined with the next one.
 */

export const FIRST_MAX = 120;
export const LATER_MAX = 400;
const SHORT = 25;
/** A comma cut is used only when it leaves at least this much in the piece. */
const MIN_CLAUSE = 40;

const ABBREVIATIONS = new Set([
  'π.χ.',
  'κ.λπ.',
  'κ.λ.π.',
  'κ.ά.',
  'δηλ.',
  'κ.',
  'κα.',
  'σελ.',
  'αρ.',
  'τηλ.',
  'π.μ.',
  'μ.μ.',
  'βλ.',
  'e.g.',
  'i.e.',
  'etc.',
]);

const TERMINAL = /[.!?;…]+[»"'’”)\]]*(?=\s|$)/gu;
const LOWERCASE = /\p{Ll}/u;

type Range = [number, number];

function trimRange(text: string, start: number, end: number): Range | null {
  while (start < end && /\s/u.test(text[start])) start++;
  while (end > start && /\s/u.test(text[end - 1])) end--;
  return start < end ? [start, end] : null;
}

function isAbbreviation(text: string, punctuationStart: number, punctuationEnd: number): boolean {
  if (text.slice(punctuationStart, punctuationEnd) !== '.') return false;
  let wordStart = punctuationStart;
  while (wordStart > 0 && !/\s/u.test(text[wordStart - 1])) wordStart--;
  return ABBREVIATIONS.has(text.slice(wordStart, punctuationEnd).toLowerCase());
}

/** Ends (exclusive) of every sentence, before trimming. */
function sentenceEnds(text: string): number[] {
  const ends: number[] = [];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') ends.push(i);
  for (const match of text.matchAll(TERMINAL)) {
    const end = match.index + match[0].length;
    const punctuation = /^[.!?;…]+/u.exec(match[0])![0];
    if (isAbbreviation(text, match.index, match.index + punctuation.length)) continue;
    const next = /\S/u.exec(text.slice(end));
    if (next && LOWERCASE.test(next[0])) continue;
    ends.push(end);
  }
  ends.push(text.length);
  return [...new Set(ends)].sort((a, b) => a - b);
}

function sentenceRanges(text: string): Range[] {
  const ranges: Range[] = [];
  let start = 0;
  for (const end of sentenceEnds(text)) {
    const range = trimRange(text, start, end);
    if (range) ranges.push(range);
    start = end;
  }
  return ranges;
}

/** Where to cut text[start, …) so the piece stays within `limit`: after a comma, else at a space, else hard. */
function cutPoint(text: string, start: number, limit: number): number {
  const window = text.slice(start, start + limit + 1);
  for (let i = limit - 1; i >= MIN_CLAUSE - 1; i--) {
    if (/[,·]/u.test(window[i]) && /\s/u.test(window[i + 1] ?? '')) return start + i + 1;
  }
  for (let i = limit; i > 0; i--) {
    if (/\s/u.test(window[i] ?? '')) return start + i;
  }
  return start + limit;
}

/**
 * The [start, end) of each segment in `text`, trimmed, in order and without overlap. `first` says whether
 * the text starts the answer, so whether its first segment has the shorter limit.
 */
export function segmentRanges(text: string, ctx: { first: boolean }): Range[] {
  const out: Range[] = [];
  const limit = () => (ctx.first && out.length === 0 ? FIRST_MAX : LATER_MAX);

  const flush = (range: Range) => {
    let [start, end] = range;
    while (end - start > limit()) {
      const cut = cutPoint(text, start, limit());
      const piece = trimRange(text, start, cut);
      if (piece) out.push(piece);
      const rest = trimRange(text, cut, end);
      if (!rest) return;
      [start, end] = rest;
    }
    out.push([start, end]);
  };

  let current: Range | null = null;
  for (const sentence of sentenceRanges(text)) {
    if (current === null) current = sentence;
    else if (sentence[1] - current[0] <= limit()) current = [current[0], sentence[1]];
    else {
      flush(current);
      current = sentence;
    }
    if (current[1] - current[0] >= SHORT) {
      flush(current);
      current = null;
    }
  }
  if (current) flush(current);
  return out;
}

export function segment(text: string, ctx: { first: boolean }): string[] {
  return segmentRanges(text, ctx).map(([start, end]) => text.slice(start, end));
}
