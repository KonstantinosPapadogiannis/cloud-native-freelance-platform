/**
 * Decides what happens to a committed transcript (§6, §10) before anything reaches the assistant.
 * Order: drop, then confirm-hint, then review, then send. A bare yes or no never goes out while a card waits:
 * confirming is done only with the button on the card.
 */
import { SPEECH } from '../strings';

export type Transcript = { text: string; reconnected: boolean; truncated: boolean; error?: string };
export type GateVerdict = 'send' | 'review' | 'confirm-hint' | 'drop';

const FILLER = /^(?:ε+|α+|μ+|ε+μ+|χ+μ+|ω+|e+r*m*|u+h*m*|h+m+|m+h*m*)$/u;

/** Consent and refusal words, folded: no accents, small letters, «κάν' το» joined. */
const CONSENT = new Set([
  'ναι',
  'οκ',
  'οκει',
  'ok',
  'okay',
  'ενταξει',
  'σωστα',
  'σωστο',
  'επιβεβαιωνω',
  'επιβεβαιωσε',
  'επιβεβαιωση',
  'προχωρα',
  'προχωρησε',
  'καντο',
  'κανετο',
  'συμφωνω',
  'βεβαιως',
  'σιγουρα',
  'οχι',
  'ακυρο',
  'ακυρωσε',
  'ακυρωση',
]);
const MAX_CONSENT_WORDS = 3;

function words(text: string): string[] {
  const folded = text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’`΄]/gu, '')
    .replace(/(?<!\p{L})καν(ε)?\s+το(?!\p{L})/gu, 'καν$1το');
  return folded.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

export function gate(t: Transcript, ctx: { pending: boolean }): GateVerdict {
  const said = words(t.text);
  if (said.length === 0 || said.every((w) => FILLER.test(w))) return 'drop';
  if (ctx.pending && said.length <= MAX_CONSENT_WORDS && said.every((w) => CONSENT.has(w))) return 'confirm-hint';
  const letters = t.text.match(/\p{L}/gu)?.length ?? 0;
  if (letters < 2 || t.truncated || t.reconnected || t.error) return 'review';
  return 'send';
}

export function gateNotice(verdict: GateVerdict): string | null {
  switch (verdict) {
    case 'drop':
      return SPEECH.notHeard;
    case 'review':
      return SPEECH.unsure;
    case 'confirm-hint':
      return SPEECH.confirmByButton;
    default:
      return null;
  }
}
