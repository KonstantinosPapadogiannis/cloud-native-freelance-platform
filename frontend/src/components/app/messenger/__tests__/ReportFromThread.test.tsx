import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import el from '@/i18n/el';
import * as app from '@/api/app';
import type { Conversation } from '@/api/appTypes';
import { Thread } from '@/components/app/messenger/Thread';

vi.mock('@/api/app', () => ({
  MESSAGE_PAGE_SIZE: 50,
  getMessages: vi.fn(),
  markChatRead: vi.fn(),
  sendAttachment: vi.fn(),
  sendMessage: vi.fn(),
  submitReport: vi.fn(),
}));

const m = vi.mocked(app);
const t = el.app.messenger;

const conversation: Conversation = {
  projectId: 7,
  projectTitle: 'Online κρατήσεις για ξενώνα',
  projectStatus: 'IN_PROGRESS',
  freelancerUsername: 'eleni',
  counterpartUsername: 'eleni',
  counterpartName: 'Ελένη Καραγιάννη',
  counterpartAvatarUrl: null,
  lastMessage: null,
  lastAttachmentName: null,
  lastMessageSender: null,
  lastMessageAt: null,
  unreadCount: 0,
  canSend: true,
  sendBlock: null,
};

function open(over: Partial<Conversation> = {}) {
  render(
    <Thread
      conversation={{ ...conversation, ...over }}
      me="client"
      online={false}
      status="open"
      reloadKey={0}
      subscribe={() => () => undefined}
      sendFrame={() => true}
      onChanged={() => undefined}
      onBack={() => undefined}
      onUnsent={() => undefined}
      onRestored={() => undefined}
      uploading={false}
      onSending={() => () => undefined}
    />,
  );
  return screen.getByRole('button', { name: t.actions });
}

async function openDialog(menu: HTMLElement) {
  await userEvent.click(menu);
  await userEvent.click(await screen.findByRole('menuitem', { name: t.report }));
  return screen.findByRole('dialog', { name: t.report });
}

describe('reporting a conversation from its header', () => {
  beforeEach(() => {
    m.getMessages.mockResolvedValue({ messages: [], total: 0 });
    m.submitReport.mockReset().mockResolvedValue(undefined);
  });

  it('sends the report with the conversation freelancer and says it was sent', async () => {
    const menu = open();
    const dialog = await openDialog(menu);
    expect(dialog).toHaveTextContent('Ελένη Καραγιάννη · Online κρατήσεις για ξενώνα');
    const field = screen.getByLabelText(el.app.tools.reason);
    expect(field).toHaveFocus();
    await userEvent.type(field, '  Ζητά πληρωμή εκτός πλατφόρμας.  ');
    await userEvent.click(screen.getByRole('button', { name: el.app.tools.reportSend }));

    expect(m.submitReport).toHaveBeenCalledWith(7, 'Ζητά πληρωμή εκτός πλατφόρμας.', 'eleni');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText(el.app.tools.reportDone)).toBeInTheDocument();
    await waitFor(() => expect(menu).toHaveFocus());
  });

  it('takes the confirmation away after a while', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await openDialog(open());
    await userEvent.type(screen.getByLabelText(el.app.tools.reason), 'Ζητά πληρωμή εκτός πλατφόρμας.');
    await userEvent.click(screen.getByRole('button', { name: el.app.tools.reportSend }));
    await screen.findByText(el.app.tools.reportDone);

    await act(() => vi.advanceTimersByTimeAsync(10_000));

    expect(screen.queryByText(el.app.tools.reportDone)).not.toBeInTheDocument();
    vi.useRealTimers();
  });

  it('asks for a reason before sending', async () => {
    await openDialog(open());
    await userEvent.click(screen.getByRole('button', { name: el.app.tools.reportSend }));
    expect(screen.getByText(el.app.tools.reasonRequired)).toBeInTheDocument();
    expect(m.submitReport).not.toHaveBeenCalled();
  });

  it.each(['Escape', 'cancel'])('closes with %s and returns focus to the menu button', async (how) => {
    const menu = open();
    await openDialog(menu);
    if (how === 'Escape') await userEvent.keyboard('{Escape}');
    else await userEvent.click(screen.getByRole('button', { name: t.reportCancel }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(menu).toHaveFocus());
    expect(m.submitReport).not.toHaveBeenCalled();
  });

  it('is available in a read-only conversation', async () => {
    const menu = open({ canSend: false, projectStatus: 'COMPLETED', sendBlock: 'PROJECT_CLOSED' });
    expect(menu).toBeEnabled();
    await openDialog(menu);
  });
});
