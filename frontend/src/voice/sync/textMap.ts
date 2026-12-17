/**
 * Finds the words of a rendered message in the markdown it came from, so a [from, to) span of the renderer (§10)
 * can be shown on the screen. It only reads the DOM: MessageList stays as React left it.
 */

/** `node.data.slice(start, end)` is the word; `at` is where it begins in the message text. */
export type Word = { node: Text; start: number; end: number; at: number };

/**
 * How far ahead a word may be. Between two words of the screen the source has only marks and link addresses; a
 * copy further away is another word, and following it would leave everything in between without a place.
 */
const REACH = 300;

export function mapWords(root: Element, source: string): Word[] {
  const words: Word[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let from = 0;
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    for (const match of node.data.matchAll(/\S+/gu)) {
      const [word] = match;
      const found = source.slice(from, from + REACH + word.length).indexOf(word);
      const at = found < 0 ? from : from + found;
      words.push({ node, start: match.index, end: match.index + word.length, at });
      if (found >= 0) from = at + word.length;
    }
  }
  return words;
}
