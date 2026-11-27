import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import el from '@/i18n/el';
import { setTheme } from '@/lib/theme';
import { ThemeToggle } from '../ThemeToggle';

vi.unmock('axios');

beforeEach(() => {
  vi.mocked(window.matchMedia).mockReturnValue({ matches: false } as MediaQueryList);
  localStorage.clear();
});

const radio = (name: string) => screen.getByRole('radio', { name });

it('is a labelled group of three choices with system preselected', () => {
  render(<ThemeToggle />);
  expect(screen.getByRole('group', { name: el.theme.label })).toBeInTheDocument();
  expect(screen.getAllByRole('radio')).toHaveLength(3);
  expect(radio(el.theme.system)).toBeChecked();
});

it('applies and remembers the chosen theme', async () => {
  render(<ThemeToggle />);
  await userEvent.click(radio(el.theme.dark));
  expect(radio(el.theme.dark)).toBeChecked();
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(localStorage.getItem('ergohub.theme')).toBe('dark');
});

it('keeps two toggles (sidebar and menu) in step without sharing a radio group', async () => {
  setTheme('system');
  render(
    <>
      <ThemeToggle />
      <ThemeToggle />
    </>,
  );
  const [first, second] = screen.getAllByRole('radio', { name: el.theme.light });
  await userEvent.click(first);
  expect(second).toBeChecked();
  expect(first).toBeChecked();
});
