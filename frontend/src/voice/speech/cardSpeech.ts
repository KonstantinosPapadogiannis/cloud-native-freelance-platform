/**
 * What the voice says about a confirmation card (§10). It only describes the card: confirming stays with the
 * button on the card, never with the voice.
 */
import type { UseAssistant } from '@/hooks/useAssistant';
import { SPEECH } from '../strings';
import { applyLexicon } from './lexicon';
import { isIdentifier } from './render';

export type Card = UseAssistant['pending'][number];

const MAX_PAIRS = 3;
const MAX_VALUE = 120;

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const withoutEndPunctuation = (s: string) => s.trim().replace(/[\s.:;,·!]+$/u, '');

function lowerFirst(title: string): string {
  const first = title.split(/\s/u)[0];
  const acronym = (first.match(/\p{L}/gu) ?? []).length > 1 && first === first.toUpperCase();
  return acronym ? title : title.charAt(0).toLowerCase() + title.slice(1);
}

function spokenValue(value: string): string {
  const v = withoutEndPunctuation(value);
  if (/^true$/iu.test(v)) return SPEECH.yes;
  if (/^false$/iu.test(v)) return SPEECH.no;
  return v;
}

export function cardSpeech(card: Card): string {
  const pairs: string[] = [];
  let omitted = false;
  for (const { label, value } of card.params) {
    const name = withoutEndPunctuation(label);
    const said = spokenValue(value);
    if (!said) continue;
    if (fold(name).startsWith('κωδικ') || said.length > MAX_VALUE || isIdentifier(said)) {
      omitted = true;
      continue;
    }
    if (pairs.length === MAX_PAIRS) {
      omitted = true;
      continue;
    }
    pairs.push(`${name}: ${said}.`);
  }
  const close = omitted ? SPEECH.cardCloseCheck : SPEECH.cardClose;
  const title = lowerFirst(withoutEndPunctuation(card.title));
  return applyLexicon([`${SPEECH.cardIntro} ${title}.`, ...pairs, close].join(' '));
}
