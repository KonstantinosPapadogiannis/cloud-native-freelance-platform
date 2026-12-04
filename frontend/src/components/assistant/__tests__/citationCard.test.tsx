import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { CitationCard } from '../CitationCard';
import { MessageList } from '../MessageList';

vi.unmock('react-router-dom');

const citation = {
  slug: 'reviews',
  version: 2,
  clauseId: 'REV-1.1',
  title: 'Ποιος μπορεί να αξιολογήσει',
  url: '/policies/reviews/v/2#REV-1.1',
};

describe('CitationCard', () => {
  it('renders a card per citation with a link to the exact version', () => {
    const second = { ...citation, slug: 'listings', version: 1, clauseId: 'LIST-4.1', title: 'Επεξεργασία' };
    render(
      <MemoryRouter>
        <MessageList
          messages={[{ id: 'm1', role: 'assistant', content: 'x (REV-1.1)', tools: [], citations: [citation, second] }]}
          pending={[]}
          thinking={false}
          role="CLIENT"
          onDecide={vi.fn()}
          reduced
        />
      </MemoryRouter>,
    );
    const links = screen.getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      '/policies/reviews/v/2#REV-1.1',
      '/policies/listings/v/1#LIST-4.1',
    ]);
  });

  it('has an accessible name and a visible focus ring', () => {
    render(
      <MemoryRouter>
        <CitationCard citation={citation} />
      </MemoryRouter>,
    );
    const link = screen.getByRole('link', { name: /REV-1\.1.*Ποιος μπορεί να αξιολογήσει.*έκδοση 2/ });
    expect(link.className).toContain('focus-visible:ring');
  });

  it('builds the link from the fields, not from a stored url', () => {
    render(
      <MemoryRouter>
        <CitationCard citation={{ ...citation, url: 'https://evil.example/' }} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link').getAttribute('href')).toBe('/policies/reviews/v/2#REV-1.1');
  });
});

describe('stored citations', () => {
  it('come back from the tools list of a stored answer and are not shown as a tool', async () => {
    const { toUiState } = await import('@/api/assistantMemory');
    const { messages } = toUiState({
      id: 'c',
      title: 't',
      messages: [
        {
          seq: 2,
          kind: 'ASSISTANT',
          content: 'x',
          tools: [{ id: 'citations', name: 'citations', title: '', status: 'ok', citations: [citation] }],
        },
      ],
      actions: [],
    } as never);
    expect(messages[0].citations).toEqual([citation]);
    expect(messages[0].tools).toEqual([]);
  });
});
