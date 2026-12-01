import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import el from '@/i18n/el';
import { ClampedText } from '../ClampedText';

const heights = (scroll: number, client: number) => {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(scroll);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(client);
};
afterEach(() => vi.restoreAllMocks());

it('expands and collapses a text that is cut off', async () => {
  heights(200, 72);
  render(<ClampedText text="Μεγάλη περιγραφή" />);
  await userEvent.click(screen.getByRole('button', { name: el.listing.expand }));
  expect(screen.getByText('Μεγάλη περιγραφή')).not.toHaveClass('line-clamp-3');
  await userEvent.click(screen.getByRole('button', { name: el.listing.collapse }));
  expect(screen.getByText('Μεγάλη περιγραφή')).toHaveClass('line-clamp-3');
});

it('offers no toggle when the whole text fits', () => {
  heights(48, 48);
  render(<ClampedText text="Μικρή" />);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
