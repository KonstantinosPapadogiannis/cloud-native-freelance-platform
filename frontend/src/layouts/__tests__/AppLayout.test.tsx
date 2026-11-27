import type { ReactElement } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import el from '@/i18n/el';
import { AppLayout } from '../AppLayout';

vi.unmock('react-router-dom');

const nav = [
  { to: '/a', label: 'Πρώτο' },
  { to: '/b', label: 'Δεύτερο' },
];

const renderAt = (path: string, ui: ReactElement) =>
  render(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>);

test('marks the current section', () => {
  renderAt('/b', <AppLayout nav={nav} />);
  expect(screen.getAllByRole('link', { name: 'Δεύτερο' })[0]).toHaveAttribute('aria-current', 'page');
  expect(screen.getAllByRole('link', { name: 'Πρώτο' })[0]).not.toHaveAttribute('aria-current');
});

test('menu button opens the navigation in a sheet', async () => {
  renderAt('/a', <AppLayout nav={nav} />);
  await userEvent.click(screen.getByRole('button', { name: el.layout.openMenu }));
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent('Πρώτο');
});

test('the menu button announces unread messages', () => {
  renderAt('/a', <AppLayout nav={[{ ...nav[0], unread: 3 }]} />);
  expect(screen.getByRole('button', { name: el.layout.openMenuUnread(3) })).toBeInTheDocument();
});

test('renders no navigation items it was not given', () => {
  renderAt('/', <AppLayout nav={[]} />);
  const names = screen
    .getAllByRole('link')
    .filter((l) => !l.closest('footer'))
    .map((l) => l.textContent);
  expect(names.every((n) => n === 'ergohub' || n === el.layout.skipToContent)).toBe(true);
});

test('offers a skip link to the main content', () => {
  renderAt('/a', <AppLayout nav={nav} />);
  expect(screen.getByRole('link', { name: el.layout.skipToContent })).toHaveAttribute('href', '#main');
});

test('the portaled menu stays inside the v2 scope with a Greek close label', async () => {
  renderAt('/a', <AppLayout nav={nav} />);
  await userEvent.click(screen.getByRole('button', { name: el.layout.openMenu }));
  const dialog = await screen.findByRole('dialog');
  expect(dialog.closest('[data-ui="v2"]')).not.toBeNull();
  expect(screen.getByRole('button', { name: el.layout.closeMenu })).toBeInTheDocument();
});

test('choosing a link in the menu closes it', async () => {
  renderAt('/a', <AppLayout nav={nav} />);
  await userEvent.click(screen.getByRole('button', { name: el.layout.openMenu }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(within(dialog).getByRole('link', { name: 'Δεύτερο' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

test('the logo leads to the first nav item (the role dashboard), not the public home', () => {
  render(
    <MemoryRouter initialEntries={['/admin/users']}>
      <AppLayout nav={[{ to: '/admin/dashboard', label: 'Επισκόπηση' }]} />
    </MemoryRouter>,
  );
  for (const logo of screen.getAllByRole('link', { name: /ergohub/i }).filter((l) => !l.closest('footer'))) {
    expect(logo).toHaveAttribute('href', '/admin/dashboard');
  }
});

test('offers the theme toggle in the sidebar and in the mobile menu', async () => {
  renderAt('/a', <AppLayout nav={nav} />);
  const aside = screen.getByRole('complementary');
  expect(within(aside).getByRole('group', { name: el.theme.label })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: el.layout.openMenu }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByRole('group', { name: el.theme.label })).toBeInTheDocument();
});
