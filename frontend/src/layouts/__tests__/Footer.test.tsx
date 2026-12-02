import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import el from '@/i18n/el';
import { Footer } from '../Footer';

vi.unmock('react-router-dom');

test('lists real links only and gives every payment logo an alt text', () => {
  render(
    <MemoryRouter>
      <Footer />
    </MemoryRouter>,
  );
  const footer = screen.getByRole('contentinfo');
  for (const a of within(footer).getAllByRole('link')) {
    expect(a.getAttribute('href')).toMatch(/^(\/|\/[a-z-]+|https:\/\/github\.com\/)$|^https:\/\/github\.com\//);
  }
  const logos = within(footer).getAllByRole('img');
  expect(logos).toHaveLength(6);
  logos.forEach((img) => expect(img).toHaveAttribute('alt', expect.stringMatching(/\S/)));
  expect(within(footer).getByRole('img', { name: el.footer.pay.visa })).toBeInTheDocument();
  expect(footer).toHaveTextContent(String(new Date().getFullYear()));
});

// The logo sits on a white plate in both themes, so it must not follow --ink.
test('the logo keeps dark text on its white plate', () => {
  render(
    <MemoryRouter>
      <Footer />
    </MemoryRouter>,
  );
  const logo = within(screen.getByRole('contentinfo')).getByRole('link', { name: /ergo\s*hub/ });
  expect(logo).toHaveClass('text-night');
  expect(logo).not.toHaveClass('text-ink');
});
