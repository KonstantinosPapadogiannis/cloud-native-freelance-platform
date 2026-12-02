import type { ReactElement } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import el from '@/i18n/el';
import * as session from '@/lib/session';
import { PublicLayout } from '../PublicLayout';

vi.unmock('react-router-dom');

const renderAt = (path: string, ui: ReactElement) => render(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>);

test('main navigation links to the public sections', () => {
  renderAt(
    '/',
    <PublicLayout>
      <p>περιεχόμενο</p>
    </PublicLayout>,
  );
  const nav = screen.getByRole('navigation', { name: el.layout.mainNav });
  expect(within(nav).getByRole('link', { name: el.layout.findTalent })).toHaveAttribute('href', '/talent');
  expect(within(nav).getByRole('link', { name: el.layout.findWork })).toHaveAttribute('href', '/jobs');
  expect(within(nav).getByRole('link', { name: el.layout.howItWorks })).toHaveAttribute('href', '/how-it-works');
});

test('login and signup are links styled as pill buttons', () => {
  renderAt(
    '/',
    <PublicLayout>
      <p>περιεχόμενο</p>
    </PublicLayout>,
  );
  const header = within(screen.getByRole('banner'));
  const login = header.getByRole('link', { name: el.layout.login });
  const signup = header.getByRole('link', { name: el.layout.signup });
  expect(login).toHaveAttribute('href', '/login');
  expect(signup).toHaveAttribute('href', '/register');
  expect(login).toHaveClass('rounded-full');
  expect(signup).toHaveClass('rounded-full');
});

test('skip link points at main content', () => {
  renderAt(
    '/',
    <PublicLayout>
      <p>περιεχόμενο</p>
    </PublicLayout>,
  );
  expect(screen.getByRole('link', { name: el.layout.skipToContent })).toHaveAttribute('href', '#main');
  const main = screen.getByRole('main');
  expect(main).toHaveAttribute('id', 'main');
  expect(main).toHaveTextContent('περιεχόμενο');
});

test('the root opts into the v2 design system', () => {
  const { container } = renderAt('/', <PublicLayout />);
  expect(container.firstChild).toHaveAttribute('data-ui', 'v2');
});

test('choosing a link in the mobile menu closes it', async () => {
  renderAt(
    '/',
    <PublicLayout>
      <p>περιεχόμενο</p>
    </PublicLayout>,
  );
  await userEvent.click(screen.getByRole('button', { name: el.layout.openMenu }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(within(dialog).getByRole('link', { name: el.layout.findWork }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

test('a signed-in user sees a dashboard button instead of login/signup and keeps the token', () => {
  localStorage.setItem('token', 'opaque');
  vi.spyOn(session, 'getSession').mockReturnValue({ username: 'maria', role: 'ADMIN' });
  renderAt(
    '/',
    <PublicLayout>
      <p>x</p>
    </PublicLayout>,
  );
  expect(screen.getAllByRole('link', { name: el.layout.myDashboard })[0]).toHaveAttribute('href', '/admin/dashboard');
  expect(screen.queryByRole('link', { name: el.layout.login })).toBeNull(); // header and footer alike
  expect(localStorage.getItem('token')).toBe('opaque');
  localStorage.clear();
});

test('the header offers the theme toggle at every width', () => {
  renderAt(
    '/',
    <PublicLayout>
      <p>x</p>
    </PublicLayout>,
  );
  const group = within(screen.getByRole('banner')).getByRole('group', { name: el.theme.label });
  expect(group.closest('.hidden')).toBeNull();
});
