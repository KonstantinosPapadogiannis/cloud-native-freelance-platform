import { ArrowUpRight } from 'lucide-react';
import type { Role } from '@/api/appTypes';
import el from '@/i18n/el';

/** Starter questions for the signed-in role. The role comes from the session, never from user input. */
export function Suggestions({ role, onPick }: { role: Role; onPick: (text: string) => void }) {
  const list: readonly string[] = el.assistant.suggestions[role] ?? [];
  if (list.length === 0) return null;
  return (
    <div>
      <p className="mb-2.5 text-xs text-night-ink-2">{el.assistant.suggestionsLabel}</p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {list.map((s) => (
          <li key={s}>
            <button
              type="button"
              onClick={() => onPick(s)}
              className="group flex w-full items-center justify-between gap-3 rounded-[14px] bg-night-2 px-4 py-3 text-left text-sm leading-snug text-night-ink outline-none ring-1 ring-transparent transition-[background-color,color,box-shadow,scale] duration-200 hover:bg-white/10 hover:text-white hover:ring-white/15 focus-visible:ring-[3px] focus-visible:ring-lime active:scale-[0.99]"
            >
              <span>{s}</span>
              <ArrowUpRight
                aria-hidden="true"
                className="size-4 shrink-0 text-night-ink-2 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-lime"
              />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
