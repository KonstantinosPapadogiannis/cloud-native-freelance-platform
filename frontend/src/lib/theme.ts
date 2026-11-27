export type Theme = 'system' | 'light' | 'dark';

const KEY = 'ergohub.theme';
// Keep in step with --bg in styles/tokens.css and with public/theme.js.
const THEME_COLOR = { light: '#F3F0EA', dark: '#1A1714' };
const listeners = new Set<() => void>();
/** Light unless the visitor picked dark, or asked to follow the OS. */
const isChoice = (value: string | null): value is Theme => value === 'dark' || value === 'system';
/** A choice that could not be saved still holds until the page is reloaded. */
let unsaved: Theme | null = null;

const darkOs = () => window.matchMedia('(prefers-color-scheme: dark)');

export function getTheme(): Theme {
  if (unsaved) return unsaved;
  try {
    const stored = localStorage.getItem(KEY);
    return isChoice(stored) ? stored : 'light';
  } catch {
    return 'light';
  }
}

function apply() {
  const choice = getTheme();
  const theme = choice === 'system' ? (darkOs().matches ? 'dark' : 'light') : choice;
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme]);
}

export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(KEY, theme);
    unsaved = null;
  } catch {
    unsaved = theme;
  }
  apply();
  listeners.forEach((listener) => listener());
}

export function subscribeTheme(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Applies the theme and keeps following the OS while the choice is "system". Returns a stop function. */
export function watchSystemTheme() {
  const query = darkOs();
  apply();
  query.addEventListener('change', apply);
  return () => query.removeEventListener('change', apply);
}
