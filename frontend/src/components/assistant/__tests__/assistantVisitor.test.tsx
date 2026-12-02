import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.unmock('react-router-dom');
vi.unmock('axios');

import el from '@/i18n/el';
import { AssistantLauncher } from '../AssistantLauncher';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('anonymous visitor', () => {
  it('sees only the sign-in invitation and triggers no /assistant request', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network expected'));
    render(
      <MemoryRouter>
        <AssistantLauncher />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole('button', { name: el.assistant.open }));
    expect(await screen.findByRole('link', { name: el.assistant.login.cta })).toHaveAttribute('href', '/login');
    expect(screen.queryByLabelText(el.assistant.inputLabel)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('gets focus inside the panel, so Esc closes it', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AssistantLauncher />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('button', { name: el.assistant.open }));
    const link = await screen.findByRole('link', { name: el.assistant.login.cta });
    await waitFor(() => expect(link).toHaveFocus());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('button', { name: el.assistant.open })).toHaveFocus();
  });

  it('keeps Tab inside the open panel, so focus never goes behind it', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AssistantLauncher />
        <button type="button">behind</button>
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('button', { name: el.assistant.open }));
    const link = await screen.findByRole('link', { name: el.assistant.login.cta });
    const close = screen.getByRole('button', { name: el.assistant.close });
    await waitFor(() => expect(link).toHaveFocus());
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    expect(link).toHaveFocus();
  });

  it('can put the homepage card away to a handle, which brings it back', async () => {
    render(
      <MemoryRouter>
        <AssistantLauncher />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole('button', { name: el.assistant.dismiss }));
    expect(screen.queryByRole('button', { name: el.assistant.open })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: el.assistant.restore }));
    expect(screen.getByRole('button', { name: el.assistant.open })).toHaveFocus();
  });
});
