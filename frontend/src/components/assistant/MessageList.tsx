import { motion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import type { Role } from '@/api/appTypes';
import el from '@/i18n/el';
import type { PendingAction, ToolCall, UiMessage } from '@/hooks/useAssistant';
import { ConfirmCard } from './ConfirmCard';
import { CitationCard } from './CitationCard';
import { EntityCard } from './EntityCard';
import { Markdown } from './Markdown';
import { ToolChip } from './ToolChip';

const isDecision = (t: ToolCall) => t.id.startsWith('confirm-');

function ToolList({ tools }: { tools: ToolCall[] }) {
  return (
    <ul className="m-0 list-none space-y-1 p-0">
      {tools.map((t) => (
        <ToolChip key={t.id} tool={t} />
      ))}
    </ul>
  );
}

function Tools({ tools }: { tools: ToolCall[] }) {
  if (tools.length === 0) return null;
  const running = tools.some((t) => t.status === 'running');
  if (running) return <ToolList tools={tools} />;
  // The outcome of a decided card stays visible; only the lookup steps collapse.
  const steps = tools.filter((t) => !isDecision(t));
  const decisions = tools.filter(isDecision);
  const stepsView =
    steps.length <= 1 ? (
      <ToolList tools={steps} />
    ) : (
      <details className="group">
        <summary className="cursor-pointer list-none text-xs text-night-ink-2 outline-none focus-visible:ring-[3px] focus-visible:ring-lime">
          {el.assistant.steps(steps.length)}
        </summary>
        <div className="mt-1.5">
          <ToolList tools={steps} />
        </div>
      </details>
    );
  return (
    <div className="space-y-1">
      {steps.length > 0 && stepsView}
      {decisions.length > 0 && <ToolList tools={decisions} />}
    </div>
  );
}

export function MessageList({
  messages,
  pending,
  thinking,
  role,
  onDecide,
  reduced = false,
}: {
  messages: UiMessage[];
  pending: PendingAction[];
  thinking: boolean;
  role: Role | null;
  onDecide: (id: string, approve: boolean) => Promise<void>;
  reduced?: boolean;
}) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [messages, pending]);

  const last = messages[messages.length - 1];
  return (
    <div role="log" aria-live="polite" aria-label={el.assistant.title} className="space-y-5">
      {messages.map((m) => {
        if (m.role === 'user') {
          return (
            <motion.div
              key={m.id}
              initial={reduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduced ? 0 : 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="flex justify-end"
            >
              <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-[18px] bg-night-2 px-3.5 py-2.5 text-sm text-white">
                <span className="sr-only">{el.assistant.youSaid}: </span>
                {m.content}
              </p>
            </motion.div>
          );
        }
        // Two tools can return the same record (my_projects and the applications): show it once.
        const entities = [
          ...new Map(m.tools.flatMap((t) => t.entities ?? []).map((e) => [`${e.kind}-${e.id}`, e])).values(),
        ];
        const waiting =
          thinking && m.id === last?.id && m.content === '' && !m.tools.some((t) => t.status === 'running');
        return (
          <motion.div
            key={m.id}
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0 : 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-2.5 text-night-ink"
          >
            <span className="sr-only">{el.assistant.assistantSaid}: </span>
            <Tools tools={m.tools} />
            {waiting && <p className="assistant-shimmer text-sm text-night-ink-2">{el.assistant.thinking}</p>}
            {m.content !== '' && <Markdown>{m.content}</Markdown>}
            {entities.length > 0 && (
              <ul className="m-0 list-none space-y-2 p-0">
                {entities.map((e) => (
                  <li key={`${e.kind}-${e.id}`}>
                    <EntityCard entity={e} role={role} />
                  </li>
                ))}
              </ul>
            )}
            {m.citations && m.citations.length > 0 && (
              <section aria-label={el.assistant.citation.heading} className="space-y-1.5">
                <h3 className="m-0 text-xs font-semibold uppercase tracking-wide text-night-ink-2">
                  {el.assistant.citation.heading}
                </h3>
                <ul className="m-0 list-none space-y-1.5 p-0">
                  {m.citations.map((c) => (
                    <li key={`${c.slug}-${c.version}-${c.clauseId}`}>
                      <CitationCard citation={c} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {pending
              .filter((p) => p.messageId === m.id)
              .map((p) => (
                <ConfirmCard key={p.id} action={p} onDecide={onDecide} />
              ))}
          </motion.div>
        );
      })}
      <div ref={end} />
    </div>
  );
}
