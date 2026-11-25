import ReactMarkdown from 'react-markdown';

/**
 * Renders the model's answer. react-markdown never renders raw HTML (no rehype-raw), images are dropped
 * and links open in a new tab, so a prompt-injected answer cannot embed markup or load remote content.
 */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="assistant-md space-y-2 text-sm leading-relaxed [&_li]:ml-4 [&_ol]:list-decimal [&_ul]:list-disc">
      <ReactMarkdown
        disallowedElements={['img']}
        unwrapDisallowed
        components={{
          a: ({ href, children: c }) => (
            <a href={href} target="_blank" rel="noopener noreferrer" className="text-lime underline underline-offset-2">
              {c}
            </a>
          ),
          code: ({ children: c }) => <code className="rounded bg-night-2 px-1 py-0.5 text-[13px]">{c}</code>,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
