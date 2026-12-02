import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import el from '@/i18n/el';
import { ConfirmCard } from '../ConfirmCard';

const base = { id: 'a1', tool: 'post_project', title: 'Νέα αγγελία', params: [], messageId: 'm1' };
const future = () => new Date(Date.now() + 60_000).toISOString();

afterEach(() => vi.useRealTimers());

describe('ConfirmCard states', () => {
  it('card shows final status labels', () => {
    for (const s of ['CONFIRMED', 'CANCELLED', 'EXPIRED', 'FAILED', 'UNKNOWN'] as const) {
      const { unmount } = render(
        <ConfirmCard action={{ ...base, expiresAt: future(), status: s }} onDecide={vi.fn()} />,
      );
      expect(screen.getByText(el.assistant.confirm.status[s])).toBeInTheDocument();
      expect(screen.queryByRole('button')).toBeNull();
      expect(screen.queryByText(/Λήγει σε/)).toBeNull();
      unmount();
    }
  });

  it('a failed card shows its result summary', () => {
    render(
      <ConfirmCard
        action={{ ...base, expiresAt: future(), status: 'FAILED', resultSummary: 'Η υπηρεσία δεν απάντησε.' }}
        onDecide={vi.fn()}
      />,
    );
    expect(screen.getByText('Η υπηρεσία δεν απάντησε.')).toBeInTheDocument();
  });

  it('a card cut off mid-call says the outcome is unknown, not that it failed', () => {
    const summary = 'Άγνωστο αποτέλεσμα: η σύνδεση με την υπηρεσία διακόπηκε.';
    render(
      <ConfirmCard
        action={{ ...base, expiresAt: future(), status: 'UNKNOWN', resultSummary: summary }}
        onDecide={vi.fn()}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Άγνωστο αποτέλεσμα');
    expect(screen.queryByText(el.assistant.confirm.status.FAILED)).toBeNull();
    expect(screen.getByText(summary)).toBeInTheDocument();
  });

  it('pending card counts down and disables at expiry', () => {
    vi.useFakeTimers();
    render(
      <ConfirmCard
        action={{ ...base, expiresAt: new Date(Date.now() + 2_000).toISOString(), status: 'PENDING' }}
        onDecide={vi.fn()}
      />,
    );
    expect(screen.getByText('Λήγει σε 0:02')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: el.assistant.confirm.approve })).toBeEnabled();
    act(() => {
      vi.advanceTimersByTime(2_100);
    });
    expect(screen.getByText(el.assistant.confirm.expired)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: el.assistant.confirm.approve })).toBeDisabled();
  });
});
