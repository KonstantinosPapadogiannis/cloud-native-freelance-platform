import { render, screen } from '@testing-library/react';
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
    render(<MemoryRouter><AssistantLauncher /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: el.assistant.open }));
    expect(await screen.findByRole('link', { name: el.assistant.login.cta })).toHaveAttribute('href', '/login');
    expect(screen.queryByLabelText(el.assistant.inputLabel)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
