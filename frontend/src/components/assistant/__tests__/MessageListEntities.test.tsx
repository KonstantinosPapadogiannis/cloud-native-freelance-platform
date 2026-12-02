import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { MessageList } from '../MessageList';

vi.unmock('react-router-dom');

const project = { kind: 'project' as const, id: 122, label: 'Task8 έλεγχος' };
const tool = (id: string) => ({
  id,
  name: 'my_projects',
  title: 'Projects',
  status: 'ok' as const,
  entities: [project],
});

describe('MessageList entities', () => {
  it('shows an entity once when two tools returned it', () => {
    render(
      <MemoryRouter>
        <MessageList
          messages={[{ id: 'm1', role: 'assistant', content: '', tools: [tool('t1'), tool('t2')] } as never]}
          pending={[]}
          thinking={false}
          role="CLIENT"
          onDecide={vi.fn()}
          reduced
        />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole('link', { name: /Task8 έλεγχος/ })).toHaveLength(1);
  });
});
