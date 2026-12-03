import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { MessageList } from '../MessageList';

vi.unmock('react-router-dom');

const chip = (id: string, title: string, status: 'ok' | 'cancelled' = 'ok') => ({
  id,
  name: 'x',
  title,
  status,
  entities: [],
});

function show(tools: ReturnType<typeof chip>[]) {
  return render(
    <MemoryRouter>
      <MessageList
        messages={[{ id: 'm1', role: 'assistant', content: 'hi', tools } as never]}
        pending={[]}
        thinking={false}
        role="CLIENT"
        onDecide={vi.fn()}
        reduced
      />
    </MemoryRouter>,
  );
}

describe('MessageList decided cards', () => {
  it('keeps a decided card chip outside the collapsed steps', () => {
    const { container } = show([chip('t1', 'Ανοίγω το project'), chip('confirm-a1', 'Ολοκλήρωση project', 'cancelled')]);
    const outcome = screen.getByText(/Ολοκλήρωση project/);
    expect(outcome.closest('details')).toBeNull();
    // one lookup step is a plain list, so nothing is collapsed here
    expect(container.querySelector('details')).toBeNull();
  });

  it('collapses several steps but not the decision', () => {
    const { container } = show([
      chip('t1', 'Πρώτο βήμα'),
      chip('t2', 'Δεύτερο βήμα'),
      chip('confirm-a1', 'Ολοκλήρωση project', 'cancelled'),
    ]);
    expect(container.querySelector('details')).not.toBeNull();
    expect(screen.getByText(/Ολοκλήρωση project/).closest('details')).toBeNull();
    expect(screen.getByText(/Πρώτο βήμα/).closest('details')).not.toBeNull();
  });
});
