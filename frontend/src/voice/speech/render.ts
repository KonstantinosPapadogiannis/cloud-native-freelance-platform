/**
 * Speech renderer (§10): turns an answer's markdown into what the voice says. The screen always keeps the full
 * text; these rules change only what is spoken. Each segment keeps the [from, to) span of the message text it
 * came from, so the player can show that part of the screen while it is said (§8, sync per sentence). Spans
 * start at 0 and follow each other; what is not said between two segments goes with the later one, so a span
 * already handed to the player never changes while the answer streams.
 */
import { SPEECH } from '../strings';
import { lexiconEdits, type Edit } from './lexicon';
import { segmentRanges } from './segment';

export type SpokenSegment = { say: string; from: number; to: number };

export const SPEECH_LIMIT = 1200;

/**
 * Text being rewritten, with where each UTF-16 unit came from: unit i stands for source[start[i], end[i]).
 * A unit that a rule writes in stands for the whole match it replaced.
 */
type Mapped = { text: string; start: number[]; end: number[] };

/** A literal string, or a range of the match to keep as it is (offsets relative to the match). */
type Piece = string | readonly [number, number];

function fromSource(text: string): Mapped {
  const start = Array.from({ length: text.length }, (_, i) => i);
  return { text, start, end: start.map((i) => i + 1) };
}

function build(m: Mapped, edits: Array<{ at: number; length: number; pieces: Piece[] }>): Mapped {
  const parts: string[] = [];
  const start: number[] = [];
  const end: number[] = [];
  const keep = (from: number, to: number) => {
    parts.push(m.text.slice(from, to));
    for (let i = from; i < to; i++) {
      start.push(m.start[i]);
      end.push(m.end[i]);
    }
  };
  let at = 0;
  for (const edit of edits) {
    keep(at, edit.at);
    const sourceStart = m.start[edit.at];
    const sourceEnd = m.end[edit.at + edit.length - 1];
    for (const piece of edit.pieces) {
      if (typeof piece !== 'string') {
        keep(edit.at + piece[0], edit.at + piece[1]);
        continue;
      }
      parts.push(piece);
      for (let i = 0; i < piece.length; i++) {
        start.push(sourceStart);
        end.push(sourceEnd);
      }
    }
    at = edit.at + edit.length;
  }
  keep(at, m.text.length);
  return { text: parts.join(''), start, end };
}

function rewrite(m: Mapped, pattern: RegExp, replace: (match: RegExpExecArray) => Piece[] = () => []): Mapped {
  const edits = [];
  for (const match of m.text.matchAll(pattern)) {
    if (match[0].length > 0) edits.push({ at: match.index, length: match[0].length, pieces: replace(match) });
  }
  return edits.length ? build(m, edits) : m;
}

function applyEdits(m: Mapped, edits: Edit[]): Mapped {
  return build(
    m,
    edits.map((e) => ({ at: e.start, length: e.end - e.start, pieces: [e.say] })),
  );
}

const HELP_ID = String.raw`H(?:-[A-Z0-9]{2,6})+-\d+`;
const CLAUSE_ID = String.raw`[A-Z][A-Z0-9]{1,7}-\d+(?:\.\d+)*`;
const UUID = String.raw`[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}`;
const ALONE_BEFORE = String.raw`(?<![\p{L}\p{N}_-])`;
const ALONE_AFTER = String.raw`(?![\p{L}\p{N}_-]|\.\d)`;
const standalone = (body: string) => new RegExp(`${ALONE_BEFORE}${body}${ALONE_AFTER}`, 'gu');

/**
 * Whether a value reads as a code or key rather than words: help and clause IDs, UUIDs, emails, paths,
 * camelCase, snake_case, letters mixed with digits. Numbers, dates, times, amounts and Greek never do.
 */
export function isIdentifier(value: string): boolean {
  const v = value.trim();
  if (!v || /\s/u.test(v) || /\p{Script=Greek}/u.test(v)) return false;
  if (/^[\d.,:/%€$+-]+$/u.test(v)) return false;
  if (/^ergohub$/iu.test(v)) return false;
  return (
    new RegExp(`^(?:${HELP_ID}|${CLAUSE_ID}|${UUID})$`, 'u').test(v) ||
    /[_@#=/\\{}<>[\]()]|[.:][\p{L}\p{N}]/u.test(v) ||
    (/\p{L}/u.test(v) && /\p{N}/u.test(v)) ||
    /^\p{Ll}+\p{Lu}/u.test(v) ||
    /^[a-z0-9]+(?:-[a-z0-9]+){2,}$/u.test(v)
  );
}

const FENCE_OPEN = /^[ \t]{0,3}(`{3,}|~{3,})/u;

/**
 * Fenced code. A fence still open at the end is code to the end in a final answer; while the answer streams,
 * everything from it on waits.
 */
function findFences(text: string, final: boolean): { regions: Array<[number, number]>; cut: number } {
  const regions: Array<[number, number]> = [];
  const lines: Array<[number, number]> = [];
  let lineStart = 0;
  for (const piece of text.split('\n')) {
    lines.push([lineStart, lineStart + piece.length]);
    lineStart += piece.length + 1;
  }
  for (let i = 0; i < lines.length; i++) {
    const open = FENCE_OPEN.exec(text.slice(...lines[i]));
    if (!open) continue;
    const mark = open[1];
    const close = new RegExp(`^[ \\t]{0,3}${mark[0] === '`' ? '`' : '~'}{${mark.length},}[ \\t]*$`, 'u');
    let j = i + 1;
    while (j < lines.length && !close.test(text.slice(...lines[j]))) j++;
    if (j < lines.length) {
      regions.push([lines[i][0], lines[j][1]]);
      i = j;
    } else if (final) {
      regions.push([lines[i][0], text.length]);
      break;
    } else {
      return { regions, cut: lines[i][0] };
    }
  }
  return { regions, cut: text.length };
}

// Alternation, not one character class: modifiers and joiners inside a class trip no-misleading-character-class.
const EMOJI = /\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]|[\u{1F3FB}-\u{1F3FF}]|\u{FE0F}|\u{200D}|\u{20E3}/gu;

export function renderSpeech(
  text: string,
  ctx: { citations: number; final: boolean },
): { segments: SpokenSegment[]; notices: string[] } {
  const unspoken: Array<{ notice: string; at: number }> = [];

  let m = rewrite(fromSource(text), /\r/gu);
  const fences = findFences(m.text, ctx.final);
  m = { text: m.text.slice(0, fences.cut), start: m.start.slice(0, fences.cut), end: m.end.slice(0, fences.cut) };
  for (const [from] of fences.regions) unspoken.push({ notice: SPEECH.codeOnScreen, at: m.start[from] });
  m = build(
    m,
    fences.regions.map(([from, to]) => ({ at: from, length: to - from, pieces: [] })),
  );

  // Tables: every run of lines that start with a pipe.
  m = rewrite(m, /^[ \t]*\|[^\n]*(?:\n[ \t]*\|[^\n]*)*/gmu, (match) => {
    unspoken.push({ notice: SPEECH.tableOnScreen, at: m.start[match.index] });
    return [];
  });

  // Code spans: an identifier is dropped, plain words are kept.
  m = rewrite(m, /`([^`\n]+)`/gu, (match) => (isIdentifier(match[1]) ? [] : [[1, 1 + match[1].length]]));

  // Images go, links keep their text, HTML tags and autolinks go.
  m = rewrite(m, /!\[[^\]\n]*\]\([^)\n]*\)/gu);
  m = rewrite(m, /\[([^\]\n]+)\]\([^)\s]*(?:\s+"[^"\n]*")?\)/gu, (match) => [[1, 1 + match[1].length]]);
  m = rewrite(m, /<\/?[A-Za-z][^>\n]*>/gu);

  // Email addresses, URLs, bare domains and paths.
  m = rewrite(m, /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu);
  m = rewrite(m, /(?:https?:\/\/|www\.)[^\s<>()[\]«»"]*[^\s<>()[\]«»".,;:!?…'’]/giu);
  m = rewrite(
    m,
    /(?<![\p{L}\p{N}@./-])[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:gr|com|eu|org|net|io|dev|app)(?:\/[^\s«»"()]*[^\s«»"().,;:!?])?(?![\p{L}\p{N}-])/giu,
  );
  m = rewrite(m, /(?<![^\s(«"'“‘])(?:~|\.{1,2})?(?:\/[\p{L}\p{N}_~-]+(?:\.[\p{L}\p{N}_~-]+)*)+\/?/gu);

  // IDs: help IDs before clause IDs, so H-CLI-PRJ-1 is not cut in two. Then brackets left empty.
  m = rewrite(m, standalone(HELP_ID));
  m = rewrite(m, standalone(CLAUSE_ID));
  m = rewrite(m, standalone(UUID));
  m = rewrite(m, /[ \t]*[([][\s,;·]*[)\]]/gu);

  // Markdown marks: rules, headings, quotes, list markers, task boxes, emphasis, stray marks.
  m = rewrite(m, /^[ \t]{0,3}(?:[-*_][ \t]*){3,}$/gmu);
  m = rewrite(m, /^[ \t]{0,3}#{1,6}[ \t]+|[ \t]+#+[ \t]*$/gmu);
  m = rewrite(m, /^[ \t]{0,3}(?:>[ \t]?)+/gmu);
  m = rewrite(m, /^[ \t]*(?:[-*+•]|\d{1,3}[.)])[ \t]+/gmu);
  m = rewrite(m, /^\[[ xX]\][ \t]+/gmu);
  m = rewrite(m, /\*\*(?=\S)([^*\n]+?)\*\*|__(?=\S)([^_\n]+?)__|~~(?=\S)([^~\n]+?)~~/gu, (match) => {
    const inner = match[1] ?? match[2] ?? match[3];
    return [[2, 2 + inner.length]];
  });
  m = rewrite(
    m,
    /(?<![\p{L}\p{N}*])\*(?=\S)([^*\n]+?)\*(?![\p{L}\p{N}*])|(?<![\p{L}\p{N}_])_(?=\S)([^_\n]+?)_(?![\p{L}\p{N}_])/gu,
    (match) => [[1, 1 + (match[1] ?? match[2]).length]],
  );
  m = rewrite(m, /\*+|`+|~~+|[[\]]/gu);
  m = rewrite(m, EMOJI);

  // Spacing and punctuation left behind; a line that ends without punctuation ends with a full stop.
  m = rewrite(m, /[ \t]{2,}/gu, () => [[0, 1]]);
  m = rewrite(m, /^[ \t]+|[ \t]+$/gmu);
  m = rewrite(m, /[ \t]+(?=[.,;:!?…»)\]])|(?<=[«([])[ \t]+/gu);
  m = rewrite(m, /[,:·]+(?=[.!?…])/gu);
  m = rewrite(m, /[\p{L}\p{N}%€)»"'’”]$/gmu, () => [[0, 1], '.']);

  m = applyEdits(m, lexiconEdits(m.text));

  const ranges = segmentRanges(m.text, { first: true }).filter(([s, e]) => /[\p{L}\p{N}]/u.test(m.text.slice(s, e)));
  const speakable = ctx.final ? ranges : ranges.slice(0, -1);

  const segments: SpokenSegment[] = [];
  let total = 0;
  let cutAt = Infinity;
  for (let i = 0; i < speakable.length; i++) {
    const [s, e] = speakable[i];
    const say = m.text.slice(s, e).replace(/\s+/gu, ' ');
    if (total + say.length > SPEECH_LIMIT) {
      cutAt = m.start[s];
      break;
    }
    total += say.length;
    segments.push({ say, from: i === 0 ? 0 : segments[i - 1].to, to: m.end[e - 1] });
  }

  if (!ctx.final) return { segments, notices: [] };
  const notices: string[] = [];
  for (const notice of [SPEECH.codeOnScreen, SPEECH.tableOnScreen]) {
    if (unspoken.some((u) => u.notice === notice && u.at < cutAt)) notices.push(notice);
  }
  if (cutAt !== Infinity) notices.push(SPEECH.restOnScreen);
  if (ctx.citations > 0) notices.push(SPEECH.sourcesOnScreen);
  return { segments, notices };
}
