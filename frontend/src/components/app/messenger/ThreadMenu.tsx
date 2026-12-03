import { useRef, useState } from 'react';
import { EllipsisVerticalIcon, FlagIcon } from 'lucide-react';
import { Dialog, DropdownMenu } from 'radix-ui';
import el from '@/i18n/el';
import type { Conversation } from '@/api/appTypes';
import { ReportForm } from '@/components/app/ReportForm';
import { nameOf } from '@/components/app/messenger/format';

const t = el.app.messenger;

/** The header's «more» menu and the report dialog it opens; focus returns to the menu button. */
export function ThreadMenu({
  conversation,
  onReported,
}: {
  conversation: Conversation;
  onReported: (msg: string) => void;
}) {
  const [reporting, setReporting] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // Set while the menu closes because the dialog opens, so the menu does not take the focus back.
  const handingOver = useRef(false);

  return (
    <>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger
          ref={button}
          aria-label={t.actions}
          className="ml-auto flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-surface data-[state=open]:bg-surface"
        >
          <EllipsisVerticalIcon className="size-5" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            data-ui="v2"
            data-slot="thread-menu"
            align="end"
            sideOffset={6}
            className="z-50 rounded-2xl border border-ink/10 bg-surface p-1.5 text-ink shadow-panel"
            onCloseAutoFocus={(e) => {
              if (handingOver.current) e.preventDefault();
              handingOver.current = false;
            }}
          >
            <DropdownMenu.Item
              className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold whitespace-nowrap outline-none data-[highlighted]:bg-bg"
              onSelect={() => {
                handingOver.current = true;
                setReporting(true);
              }}
            >
              <FlagIcon aria-hidden="true" className="size-4" />
              {t.report}
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      <Dialog.Root open={reporting} onOpenChange={setReporting}>
        <Dialog.Portal>
          <Dialog.Overlay data-ui="v2" data-slot="report-dialog-overlay" className="fixed inset-0 z-50 bg-black/60" />
          <Dialog.Content
            data-ui="v2"
            data-slot="report-dialog"
            lang="el"
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              (e.currentTarget as HTMLElement).querySelector('textarea')?.focus();
            }}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              button.current?.focus();
            }}
            className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[30rem] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 overflow-y-auto overscroll-contain rounded-3xl bg-surface p-6 text-ink shadow-panel"
          >
            <Dialog.Title className="m-0 font-display text-2xl leading-tight font-extrabold tracking-[-0.5px]">
              {t.report}
            </Dialog.Title>
            <Dialog.Description className="m-0 text-sm text-ink-3 [overflow-wrap:anywhere]">
              {nameOf(conversation)} · {conversation.projectTitle}
            </Dialog.Description>
            <ReportForm
              projectId={conversation.projectId}
              freelancer={conversation.freelancerUsername}
              onCancel={() => setReporting(false)}
              onDone={(message) => {
                setReporting(false);
                onReported(message);
              }}
            />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
