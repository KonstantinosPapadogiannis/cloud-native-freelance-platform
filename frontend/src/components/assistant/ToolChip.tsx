import { AlertCircle, Ban, Check, Loader2 } from 'lucide-react';
import el from '@/i18n/el';
import type { ToolCall } from '@/hooks/useAssistant';

const label = {
  running: el.assistant.toolRunning,
  ok: el.assistant.toolDone,
  error: el.assistant.toolFailed,
  unknown: el.assistant.toolUnknown,
  cancelled: el.assistant.toolCancelled,
} as const;

// Write tools answer with raw data (kept for the model and the history); only prose belongs on screen.
const isRawData = (summary: string) => /^\s*[[{]/.test(summary);

/** One tool step on one line: status icon, Greek title, and the tool's own summary when it has one. */
export function ToolChip({ tool }: { tool: ToolCall }) {
  const Icon =
    tool.status === 'running'
      ? Loader2
      : tool.status === 'ok'
        ? Check
        : tool.status === 'error' || tool.status === 'unknown'
          ? AlertCircle
          : Ban;
  return (
    <li className="flex items-center gap-2 text-xs text-night-ink">
      <Icon
        aria-hidden="true"
        className={`size-3.5 shrink-0 ${tool.status === 'running' ? 'motion-safe:animate-spin text-lime' : tool.status === 'error' ? 'text-brand' : 'text-night-ink-2'}`}
      />
      <span className="truncate">
        {tool.title}
        {tool.summary && !isRawData(tool.summary) ? (
          <span className="text-night-ink-2">{` · ${tool.summary}`}</span>
        ) : null}
      </span>
      <span className="sr-only">{label[tool.status]}</span>
    </li>
  );
}
