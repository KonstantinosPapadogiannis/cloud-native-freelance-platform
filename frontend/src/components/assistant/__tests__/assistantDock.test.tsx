import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.unmock('react-router-dom');
vi.unmock('axios');

import el from '@/i18n/el';
import { AssistantLauncher } from '../AssistantLauncher';

const renderPill = () =>
  render(
    <MemoryRouter>
      <AssistantLauncher variant="pill" />
    </MemoryRouter>,
  );
const opener = () => screen.getByRole('button', { name: el.assistant.open });
const launcher = () => document.querySelector('[data-slot="assistant-launcher"]')!;
const expectTucked = (tucked: boolean) => expect(launcher()).toHaveAttribute('data-tucked', String(tucked));

/** jsdom has no layout: give the page a height and scroll it. */
function scrollPage(scrollY: number, scrollHeight = 3000) {
  vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(scrollHeight);
  Object.defineProperty(window, 'scrollY', { configurable: true, value: scrollY });
  act(() => void fireEvent.scroll(window));
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
});

describe.each(['pill', 'card'] as const)('assistant %s while scrolling', (variant) => {
  const renderWidget = () =>
    render(
      <MemoryRouter>
        <AssistantLauncher variant={variant} />
      </MemoryRouter>,
    );

  it('moves aside on the way down and returns on the way up', () => {
    renderWidget();
    scrollPage(600);
    expectTucked(true);
    scrollPage(500);
    expectTucked(false);
    scrollPage(700);
    expectTucked(true);
  });

  it('always shows near the top of the page', () => {
    renderWidget();
    scrollPage(60);
    expectTucked(false);
  });

  it('ignores a jitter of a few pixels', () => {
    renderWidget();
    scrollPage(600);
    scrollPage(596);
    expectTucked(true);
  });

  it('adds up slow scrolling in one direction', () => {
    renderWidget();
    scrollPage(600);
    for (const y of [596, 592, 588]) scrollPage(y);
    expectTucked(false);
  });

  it('does not read the bounce at the end of the page as scrolling up', () => {
    renderWidget();
    const end = 3000 - window.innerHeight;
    scrollPage(end + 80);
    scrollPage(end);
    expectTucked(true);
  });
});

describe('assistant button on the dashboards', () => {
  it('still moves aside after the panel was opened and closed', async () => {
    const user = userEvent.setup();
    renderPill();
    await user.click(opener());
    await user.click(await screen.findByRole('button', { name: el.assistant.close }));
    await waitFor(() => expect(opener()).toHaveFocus());
    scrollPage(600);
    expectTucked(true);
  });

  it('is on screen when the panel closes, even if the page was scrolled down', async () => {
    const user = userEvent.setup();
    renderPill();
    scrollPage(600);
    await user.keyboard('{Control>}k{/Control}');
    await screen.findByRole('dialog');
    await user.keyboard('{Control>}k{/Control}');
    expectTucked(false);
  });

  it('still moves aside after it was put away and brought back', async () => {
    const user = userEvent.setup();
    renderPill();
    await user.click(screen.getByRole('button', { name: el.assistant.dismiss }));
    await user.click(await screen.findByRole('button', { name: el.assistant.restore }));
    await waitFor(() => expect(opener()).toHaveFocus());
    scrollPage(600);
    expectTucked(true);
  });

  it('comes back for the keyboard', () => {
    renderPill();
    scrollPage(600);
    act(() => opener().focus());
    expectTucked(false);
  });

  it('comes back on another page', async () => {
    render(
      <MemoryRouter>
        <Link to="/elsewhere">elsewhere</Link>
        <AssistantLauncher variant="pill" />
      </MemoryRouter>,
    );
    scrollPage(600);
    await userEvent.click(screen.getByRole('link', { name: 'elsewhere' }));
    expectTucked(false);
  });

  it('can be hidden to a handle at the edge, which brings it back', async () => {
    const user = userEvent.setup();
    renderPill();
    await user.click(screen.getByRole('button', { name: el.assistant.dismiss }));
    const handle = await screen.findByRole('button', { name: el.assistant.restore });
    await waitFor(() => expect(handle).toHaveFocus());
    expect(screen.queryByRole('button', { name: el.assistant.open })).toBeNull();
    await user.click(handle);
    await waitFor(() => expect(opener()).toHaveFocus());
    expect(screen.queryByRole('button', { name: el.assistant.restore })).toBeNull();
  });

  it('stays put away after a reload, until it is brought back', async () => {
    const user = userEvent.setup();
    const first = renderPill();
    await user.click(screen.getByRole('button', { name: el.assistant.dismiss }));
    first.unmount();
    const second = renderPill();
    expect(screen.queryByRole('button', { name: el.assistant.open })).toBeNull();
    await user.click(screen.getByRole('button', { name: el.assistant.restore }));
    second.unmount();
    renderPill();
    expect(opener()).toBeInTheDocument();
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
    scrollPage(600);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
