import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { jwtDecode } from 'jwt-decode';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.unmock('react-router-dom');
vi.unmock('axios');

vi.mock('@/api/assistantMemory', async (original) => ({
  ...(await original<typeof import('@/api/assistantMemory')>()),
  // A history that is still on its way.
  listConversations: vi.fn(() => new Promise(() => {})),
}));

import { listConversations } from '@/api/assistantMemory';
import el from '@/i18n/el';
import { AssistantLauncher } from '../AssistantLauncher';
import AssistantPanel from '../AssistantPanel';

afterEach(() => localStorage.clear());

describe('opening the assistant', () => {
  it('shows the panel at once the first time, because its code was fetched beforehand', async () => {
    render(
      <MemoryRouter>
        <AssistantLauncher />
      </MemoryRouter>,
    );
    await vi.dynamicImportSettled();
    fireEvent.click(screen.getByRole('button', { name: el.assistant.open }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByText(el.states.loading)).toBeNull();
  });

  it('keeps the panel after closing, so reopening loads nothing again', async () => {
    localStorage.setItem('token', 't');
    vi.mocked(jwtDecode).mockReturnValue({ sub: 'maria', role: 'CLIENT' });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AssistantLauncher />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('button', { name: el.assistant.open }));
    const box = await screen.findByLabelText(el.assistant.inputLabel);
    await user.type(box, 'μισή ερώτηση');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: el.assistant.open }));
    expect(screen.getByLabelText(el.assistant.inputLabel)).toBe(box);
    expect(box).toHaveValue('μισή ερώτηση');
    await waitFor(() => expect(box).toHaveFocus());
    expect(listConversations).toHaveBeenCalledTimes(1);
  });

  it('does not raise the keyboard of a touch screen while it opens', () => {
    vi.mocked(window.matchMedia).mockImplementation(
      (query) =>
        ({
          matches: query === '(pointer: coarse)',
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }) as unknown as MediaQueryList,
    );
    render(
      <MemoryRouter>
        <AssistantPanel role="CLIENT" onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('dialog')).toHaveFocus();
  });

  it('does not flash the introduction while the last conversation loads', () => {
    localStorage.setItem('token', 't');
    render(
      <MemoryRouter>
        <AssistantPanel role="CLIENT" onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('status')).toHaveTextContent(el.states.loading);
    expect(screen.queryByText(el.assistant.intro.CLIENT)).toBeNull();
  });

  it('keeps native controls such as the scrollbar dark', () => {
    render(
      <MemoryRouter>
        <AssistantPanel role={null} onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('dialog')).toHaveClass('[color-scheme:dark]');
  });
});

// The introduction once offered every signed-in role "3 freelancers", which only a client is after.
describe.each(['FREELANCER', 'ADMIN'] as const)('what the assistant offers a signed-in %s', (role) => {
  const clientOffer = /θα σου προτείνω 3 freelancers|καφεκοπτείο/;

  it('speaks to their own work inside the panel', () => {
    render(
      <MemoryRouter>
        <AssistantPanel role={role} onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('dialog')).toHaveTextContent(/Ρώτα με/);
    expect(screen.getByRole('dialog')).not.toHaveTextContent(clientOffer);
    expect(screen.queryByPlaceholderText(clientOffer)).toBeNull();
  });

  it('speaks to their own work on the closed card', () => {
    localStorage.setItem('token', 't');
    vi.mocked(jwtDecode).mockReturnValue({ sub: 'nikos', role });
    render(
      <MemoryRouter>
        <AssistantLauncher />
      </MemoryRouter>,
    );
    const card = screen.getByRole('button', { name: el.assistant.open });
    expect(card).toHaveTextContent(/Ρώτα με/);
    expect(card).not.toHaveTextContent(clientOffer);
  });
});
