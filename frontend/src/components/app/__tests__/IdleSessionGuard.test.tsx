import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import el from '@/i18n/el';
import { useIdleSession } from '@/hooks/useIdleSession';
import { IdleSessionGuard } from '../IdleSessionGuard';

vi.mock('@/hooks/useIdleSession', () => ({ useIdleSession: vi.fn() }));

const stay = vi.fn(() => Promise.resolve());
const signOut = vi.fn();

function guard(warning: boolean, secondsLeft = 120) {
  vi.mocked(useIdleSession).mockReturnValue({ warning, secondsLeft, stay, signOut });
  return render(<IdleSessionGuard />);
}

beforeEach(() => {
  stay.mockClear();
  signOut.mockClear();
});

test('shows nothing while the session is active', () => {
  guard(false);
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

test('warns with a title, a description, the countdown and focus on staying', () => {
  guard(true, 120);
  const dialog = screen.getByRole('alertdialog');
  expect(dialog).toHaveAccessibleName(el.session.warningTitle);
  expect(dialog).toHaveAccessibleDescription(el.session.warningBody);
  expect(screen.getByRole('timer')).toHaveTextContent('2:00');
  expect(screen.getByRole('button', { name: el.session.stay })).toHaveFocus();
});

test('counts down in minutes and seconds', () => {
  guard(true, 65);
  expect(screen.getByRole('timer')).toHaveTextContent('1:05');
});

test('stay keeps the session and sign out ends it', async () => {
  guard(true);
  await userEvent.click(screen.getByRole('button', { name: el.session.stay }));
  expect(stay).toHaveBeenCalledTimes(1);
  await userEvent.click(screen.getByRole('button', { name: el.session.signOut }));
  expect(signOut).toHaveBeenCalledTimes(1);
});
