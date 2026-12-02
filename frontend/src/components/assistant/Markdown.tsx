import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import el from '@/i18n/el';

const heading: Components['h3'] = ({ children }) => (
  <h3 className="m-0 pt-1 font-display text-[15px] font-bold text-white">{children}</h3>
);

// There is no preflight, so every block element resets the browser margins itself.
const components: Components = {
  // The panel title is the h2, so anything the model writes sits one level below it.
  h1: heading,
  h2: heading,
  h3: heading,
  h4: heading,
  h5: heading,
  h6: heading,
  p: ({ children }) => <p className="m-0">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold text-white">{children}</strong>,
  ul: ({ children }) => <ul className="m-0 list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({ children, start }) => (
    <ol start={start} className="m-0 list-decimal space-y-1 pl-5">
      {children}
    </ol>
  ),
  blockquote: ({ children }) => (
    <blockquote className="m-0 border-0 border-l-2 border-solid border-white/20 pl-3 text-night-ink-2">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="m-0 border-0 border-t border-solid border-white/10" />,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-lime underline underline-offset-2">
      {children}
    </a>
  ),
  pre: ({ children }) => (
    <pre tabIndex={0} className="m-0 overflow-x-auto rounded-[10px] bg-night-2 p-3 [&_code]:p-0">
      {children}
    </pre>
  ),
  code: ({ children }) => <code className="rounded bg-night-2 px-1 py-0.5 text-[13px]">{children}</code>,
  // The panel is narrow: a wide table scrolls inside its own box, also by keyboard.
  table: ({ children }) => (
    <div
      role="group"
      aria-label={el.assistant.table}
      tabIndex={0}
      className="shrink-0 overflow-x-auto rounded-[10px] border border-solid border-white/10"
    >
      <table className="w-full border-collapse text-left text-[13px] leading-snug">{children}</table>
    </div>
  ),
  th: ({ children, style }) => (
    <th style={style} className="bg-night-2 px-2.5 py-2 text-left font-semibold text-white">
      {children}
    </th>
  ),
  td: ({ children, style }) => (
    <td style={style} className="border-0 border-t border-solid border-white/10 px-2.5 py-2 align-top">
      {children}
    </td>
  ),
};

/**
 * Renders the model's answer. react-markdown never renders raw HTML (no rehype-raw), images are dropped
 * and links open in a new tab, so a prompt-injected answer cannot embed markup or load remote content.
 */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="assistant-md flex flex-col gap-2.5 break-words text-sm leading-relaxed">
      <ReactMarkdown remarkPlugins={[remarkGfm]} disallowedElements={['img']} unwrapDisallowed components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
