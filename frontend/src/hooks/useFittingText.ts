import { useLayoutEffect, useState, type RefObject } from 'react';

/**
 * The first of `candidates` (longest first) whose width fits inside the input, so a placeholder is never cut.
 * The last candidate is the fallback. Measured in the input's own font and re-measured when it is resized.
 */
export function useFittingText(input: RefObject<HTMLInputElement | null>, candidates: string[]): string {
  const [text, setText] = useState(candidates[0]);
  const key = candidates.join('\n');
  useLayoutEffect(() => {
    const node = input.current;
    const context = document.createElement('canvas').getContext?.('2d');
    if (!node || !context || typeof ResizeObserver === 'undefined') return;
    const options = key.split('\n');
    const pick = () => {
      const style = getComputedStyle(node);
      const room = node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      setText(options.find((o) => context.measureText(o).width <= room - 4) ?? options[options.length - 1]);
    };
    pick();
    const observer = new ResizeObserver(pick);
    observer.observe(node);
    // Text widths change when the web font arrives.
    let live = true;
    void document.fonts?.ready.then(() => live && pick());
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [input, key]);
  return text;
}
