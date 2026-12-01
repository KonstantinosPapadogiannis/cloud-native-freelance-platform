vi.unmock('axios');
vi.unmock('react-router-dom');
vi.unmock('framer-motion');
import { render } from '@testing-library/react';
import App from './App';

test('renders app component', () => {
  render(<App />);
  // Passes as long as the app renders without throwing.
  expect(true).toBe(true);
});
