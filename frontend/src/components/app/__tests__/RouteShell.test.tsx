import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import el from '@/i18n/el';
import { ErrorBoundary } from '../ErrorBoundary';
import { RouteFocus } from '../RouteFocus';

vi.unmock('react-router-dom');

function Broken(): never {
  throw new Error('boom');
}

describe('ErrorBoundary', () => {
  it('a throwing child renders the error screen with reload', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(el.states.crashText);
    expect(screen.queryByRole('button', { name: el.assistant.close })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: el.states.reload }));
    expect(reload).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('RouteFocus', () => {
  const renderShell = () => {
    window.scrollTo = vi.fn();
    render(
      <MemoryRouter initialEntries={['/a']}>
        <RouteFocus />
        <Link to="/a?q=1">query</Link>
        <Link to="/b">page</Link>
        <main id="main" tabIndex={-1}>
          content
        </main>
      </MemoryRouter>,
    );
  };

  it('navigation scrolls to top and focuses main', async () => {
    renderShell();
    expect(window.scrollTo).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('link', { name: 'page' }));
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('query-only change does not move focus', async () => {
    renderShell();
    const link = screen.getByRole('link', { name: 'query' });
    await userEvent.click(link);
    expect(link).toHaveFocus();
    expect(window.scrollTo).not.toHaveBeenCalled();
  });
});
