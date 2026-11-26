import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MotionConfig } from 'framer-motion';
import App from '../App';

vi.unmock('axios');
vi.unmock('react-router-dom');
vi.mock('framer-motion', async (orig) => ({
  ...(await orig<typeof import('framer-motion')>()),
  MotionConfig: vi.fn(),
}));

it('honours the reduced motion preference on every route', () => {
  vi.mocked(MotionConfig).mockImplementation(({ children }: { children?: ReactNode }) => <>{children}</>);
  window.history.pushState({}, '', '/no-such-page');
  render(<App />);
  expect(vi.mocked(MotionConfig).mock.calls[0]?.[0]).toMatchObject({ reducedMotion: 'user' });
});
