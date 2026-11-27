import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.unmock('react-router-dom');
vi.unmock('axios');

import el from '@/i18n/el';
import { AssistantLauncher } from '../AssistantLauncher';

const renderPill = () => render(<MemoryRouter><AssistantLauncher variant="pill" /></MemoryRouter>);
const opener = () => screen.getByRole('button', { name: el.assistant.open });
const launcher = () => document.querySelector('[data-slot="assistant-launcher"]')!;

/** jsdom has no layout: give the page a height and scroll it. */
function scrollPage(scrollY: number, scrollHeight: number) {
  vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(scrollHeight);
  Object.defineProperty(window, 'scrollY', { configurable: true, value: scrollY });
  act(() => void fireEvent.scroll(window));
}

afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
});

describe('assistant button on the dashboards', () => {
  it('moves aside at the end of a long page and returns on the way up', () => {
    renderPill();
    scrollPage(2000 - window.innerHeight, 2000);
    expect(launcher()).toHaveAttribute('data-tucked', 'true');
    scrollPage(200, 2000);
    expect(launcher()).toHaveAttribute('data-tucked', 'false');
  });

  it('stays put on a page too short to scroll away from its end', () => {
    renderPill();
    scrollPage(40, window.innerHeight + 40);
    expect(launcher()).toHaveAttribute('data-tucked', 'false');
  });

  it('comes back for the keyboard, even at the end of the page', () => {
    renderPill();
    scrollPage(2000 - window.innerHeight, 2000);
    act(() => opener().focus());
    expect(opener()).toHaveFocus();
    expect(launcher()).toHaveAttribute('data-tucked', 'false');
  });

  it('can be hidden to a handle at the edge, which brings it back', async () => {
    const user = userEvent.setup();
    renderPill();
    await user.click(screen.getByRole('button', { name: el.assistant.dismiss }));
    const handle = await screen.findByRole('button', { name: el.assistant.restore });
    await waitFor(() => expect(handle).toHaveFocus());
    await waitFor(() => expect(screen.queryByRole('button', { name: el.assistant.open })).toBeNull());
    await user.click(handle);
    await waitFor(() => expect(opener()).toHaveFocus());
    await waitFor(() => expect(screen.queryByRole('button', { name: el.assistant.restore })).toBeNull());
  });

  it('returns focus to the handle when the panel was opened by shortcut while hidden', async () => {
    const user = userEvent.setup();
    renderPill();
    await user.click(screen.getByRole('button', { name: el.assistant.dismiss }));
    await screen.findByRole('button', { name: el.assistant.restore });
    await user.keyboard('{Control>}k{/Control}');
    await screen.findByRole('dialog');
    await user.keyboard('{Control>}k{/Control}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(screen.getByRole('button', { name: el.assistant.restore })).toHaveFocus());
  });

  it('never hides the open panel, however far the page scrolls', async () => {
    renderPill();
    await userEvent.click(opener());
    await screen.findByRole('dialog');
    scrollPage(2000 - window.innerHeight, 2000);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
