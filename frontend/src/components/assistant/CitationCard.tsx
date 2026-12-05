import { FileText } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { AssistantCitation } from '@/api/assistant';
import el from '@/i18n/el';

/** The exact version of the clause the answer relies on; the policy page scrolls to the clause. */
function citationHref({ slug, version, clauseId }: AssistantCitation): string {
  return `/policies/${encodeURIComponent(slug)}/v/${version}#${encodeURIComponent(clauseId)}`;
}

/** The link's name is its visible text (title, section, version), so the name contains the label (WCAG 2.5.3). */
export function CitationCard({ citation }: { citation: AssistantCitation }) {
  return (
    <Link
      to={citationHref(citation)}
      className="flex items-center gap-3 rounded-[14px] bg-night-2 p-2.5 outline-none transition-colors hover:bg-white/10 focus-visible:ring-[3px] focus-visible:ring-lime"
    >
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-white/10 text-night-ink"
      >
        <FileText className="size-4" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-white">{citation.title}</span>
        <span className="block text-xs text-night-ink-2">
          {el.assistant.citation.section(citation.clauseId)} · {el.assistant.citation.version(citation.version)}
        </span>
      </span>
    </Link>
  );
}
