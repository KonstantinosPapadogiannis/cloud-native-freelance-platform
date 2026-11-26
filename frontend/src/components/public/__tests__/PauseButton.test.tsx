import { render, screen } from '@testing-library/react';
import { PauseButton } from '../PauseButton';

vi.unmock('framer-motion');

// A file of its own: framer-motion reads the preference once and caches it.
test('offers no pause when reduced motion already holds everything still', () => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: true, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(),
  }));
  render(<PauseButton paused={false} onToggle={() => undefined} />);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
