import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ConversationSummary } from '@/api/assistantMemory';
import el from '@/i18n/el';
import { ConversationList } from '../ConversationList';

const now = Date.now();
const list: ConversationSummary[] = [
  { id: 'a', title: 'Παλιά', updatedAt: new Date(now - 3 * 86_400_000).toISOString() },
  { id: 'b', title: 'Νέα αγγελία', updatedAt: new Date(now - 60_000).toISOString() },
];

describe('ConversationList', () => {
  it('lists newest first and opens on click', async () => {
    const onOpen = vi.fn();
    render(
      <ConversationList conversations={list} loading={false} activeId={null} onOpen={onOpen} onDelete={vi.fn()} />,
    );
    const rows = screen.getAllByRole('button', { name: /Παλιά|Νέα αγγελία/ }).filter((b) => b.hasAttribute('data-row'));
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('Νέα αγγελία'),
      expect.stringContaining('Παλιά'),
    ]);
    await userEvent.click(rows[0]);
    expect(onOpen).toHaveBeenCalledWith('b');
  });

  it('delete needs two steps', async () => {
    const onDelete = vi.fn().mockResolvedValue(undefined);
    render(
      <ConversationList conversations={list} loading={false} activeId={null} onOpen={vi.fn()} onDelete={onDelete} />,
    );
    await userEvent.click(screen.getByRole('button', { name: el.assistant.history.remove('Παλιά') }));
    expect(onDelete).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: el.assistant.history.removeYes }));
    expect(onDelete).toHaveBeenCalledWith('a');
  });

  it('declining the second step keeps the conversation', async () => {
    const onDelete = vi.fn();
    render(
      <ConversationList conversations={list} loading={false} activeId={null} onOpen={vi.fn()} onDelete={onDelete} />,
    );
    await userEvent.click(screen.getByRole('button', { name: el.assistant.history.remove('Παλιά') }));
    await userEvent.click(screen.getByRole('button', { name: el.assistant.history.removeNo }));
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: el.assistant.history.remove('Παλιά') })).toBeTruthy();
  });

  it('shows the empty text and the loading skeleton', () => {
    const { rerender } = render(
      <ConversationList conversations={[]} loading={false} activeId={null} onOpen={vi.fn()} onDelete={vi.fn()} />,
    );
    expect(screen.getByText(el.assistant.history.empty)).toBeTruthy();
    rerender(<ConversationList conversations={[]} loading activeId={null} onOpen={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByRole('status', { name: el.assistant.history.loading })).toBeTruthy();
  });
});
