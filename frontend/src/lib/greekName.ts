const GREEK_NAME = /^[\p{Script=Greek}-]+(\s+[\p{Script=Greek}-]+){0,2}$/u;
const MASCULINE = /.(ης|ής|ας|άς|ος|ός)$/iu;
const VOWELS = /[αεηιουωάέήίόύώϊϋΐΰ]/;
const ACCENTED = /[άέήίόύώΐΰ]/g;

function word(w: string): string {
  if (!MASCULINE.test(w)) return w;
  const lower = w.toLocaleLowerCase('el');
  if (lower.endsWith('ός')) return `${w.slice(0, -2)}έ`;
  if (!lower.endsWith('ος')) return w.slice(0, -1);
  // -ος: stress on the second to last syllable gives -ο (Νίκο), further back gives -ε (Αλέξανδρε).
  const head = lower.slice(0, -2);
  const stress = Math.max(-1, ...Array.from(head.matchAll(ACCENTED), (m) => m.index));
  if (stress < 0) return w;
  return `${w.slice(0, -2)}${VOWELS.test(head.slice(stress + 1)) ? 'ε' : 'ο'}`;
}

/**
 * Greek vocative of a person's name, for greetings. Only a Greek name whose first word is masculine changes.
 * Mirrors GreekNames.java in the backend.
 */
export function vocative(name: string): string {
  const trimmed = name.trim();
  if (!GREEK_NAME.test(trimmed)) return name;
  const words = trimmed.split(/\s+/);
  return MASCULINE.test(words[0]) ? words.map(word).join(' ') : name;
}

/** True for a name that reads naturally inside a Greek sentence. */
export function isGreekName(name: string): boolean {
  return GREEK_NAME.test(name.trim());
}
