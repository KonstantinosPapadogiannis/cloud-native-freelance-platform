import type { Element, ElementContent } from 'hast';
import type { Root } from 'mdast';
import type { ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import { Link, useLocation } from 'react-router-dom';
import remarkGfm from 'remark-gfm';
import el from '@/i18n/el';
import { Badge } from '@/components/ui/badge';

const t = el.policies;
/** The same shape the corpus checker and the chunker accept, such as `REV-3.2`. */
const CLAUSE_HEADING = /^([A-Z]+-\d+(?:\.\d+)*)\s/;
const TAG_COMMENT = /^<!--\s*tag:\s*(\w+)/;

/** Turns each clause's tag comment into a labelled paragraph. All other raw HTML is skipped. */
function remarkClauseTags() {
  return (tree: Root) => {
    tree.children = tree.children.map((node) => {
      const tag = node.type === 'html' ? TAG_COMMENT.exec(node.value)?.[1] : undefined;
      if (!tag || !Object.hasOwn(t.tags, tag)) return node;
      return {
        type: 'paragraph',
        data: { hProperties: { 'data-tag': tag } },
        children: [{ type: 'text', value: t.tags[tag as keyof typeof t.tags] }],
      };
    });
  };
}

function textOf(node: Element | ElementContent): string {
  if (node.type === 'text') return node.value;
  return node.type === 'element' ? node.children.map(textOf).join('') : '';
}

const h2: Components['h2'] = ({ children }) => (
  <h2 className="m-0 mt-6 first:mt-0 font-display text-2xl font-extrabold tracking-[-0.5px]">{children}</h2>
);

function ClauseHeading({ node, children }: { node?: Element; children?: ReactNode }) {
  const { pathname } = useLocation();
  const id = node ? CLAUSE_HEADING.exec(textOf(node))?.[1] : undefined;
  return (
    <h3 id={id} className="m-0 mt-6 first:mt-0 scroll-mt-6 font-display text-xl font-extrabold tracking-[-0.3px]">
      {id ? (
        <Link to={{ pathname, hash: id }} title={t.clauseLink} className="underline-offset-4 hover:underline">
          {children}
        </Link>
      ) : (
        children
      )}
    </h3>
  );
}

const components: Components = {
  h1: h2,
  h2,
  h3: ClauseHeading,
  p: ({ node, children }) =>
    node?.properties['data-tag'] !== undefined ? (
      <Badge variant="outline" className="whitespace-normal">
        {children}
      </Badge>
    ) : (
      <p className="m-0 leading-relaxed">{children}</p>
    ),
  ul: ({ children }) => <ul className="m-0 list-disc space-y-1 pl-6">{children}</ul>,
  ol: ({ children, start }) => (
    <ol start={start} className="m-0 list-decimal space-y-1 pl-6">
      {children}
    </ol>
  ),
  a: ({ href, children }) => (
    <a href={href} className="font-medium underline underline-offset-2">
      {children}
    </a>
  ),
  table: ({ children }) => (
    <div tabIndex={0} className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">{children}</table>
    </div>
  ),
  th: ({ children, style }) => (
    <th style={style} className="border-0 border-b border-solid border-ink-2/30 px-2 py-2">
      {children}
    </th>
  ),
  td: ({ children, style }) => (
    <td style={style} className="border-0 border-b border-solid border-ink-2/15 px-2 py-2 align-top">
      {children}
    </td>
  ),
};

export function PolicyBody({ body }: { body: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkClauseTags]}
        skipHtml
        disallowedElements={['img']}
        components={components}
      >
        {body}
      </ReactMarkdown>
    </div>
  );
}
