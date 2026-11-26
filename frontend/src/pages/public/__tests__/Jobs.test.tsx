import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import * as publicApi from '@/api/public';
import el from '@/i18n/el';
import Jobs from '../Jobs';

vi.unmock('axios');
vi.unmock('framer-motion');
vi.unmock('react-router-dom');
vi.mock('@/api/public', async (orig) => ({ ...(await orig<typeof publicApi>()), getPublicProjects: vi.fn() }));

const scrolled: { target: Element; options: unknown }[] = [];

beforeEach(() => {
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element, options?: unknown) {
    scrolled.push({ target: this, options });
  };
  vi.mocked(publicApi.getPublicProjects).mockImplementation(async (page = 0) => ({
    items: [{ id: page + 1, title: `Έργο ${page + 1}`, description: null, budget: null, deadline: null, imageUrl: null }] as never,
    page, size: 12, total: 24, totalPages: 2,
  }));
});
afterEach(() => {
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

const reducedMotion = (reduce: boolean) => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reduce, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(),
  }));
};

async function nextPage() {
  render(
    <MemoryRouter>
      <Jobs />
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { name: 'Έργο 1' });
  expect(scrolled).toHaveLength(0);
  await userEvent.click(screen.getByRole('button', { name: el.talent.next }));
  await screen.findByRole('heading', { name: 'Έργο 2' });
}

it('scrolls to the results when the page changes', async () => {
  reducedMotion(false);
  await nextPage();
  expect(scrolled).toHaveLength(1);
  expect(scrolled[0].target.tagName).toBe('SECTION');
  expect(scrolled[0].options).toEqual({ behavior: 'smooth', block: 'start' });
});

it('jumps without animation under reduced motion', async () => {
  reducedMotion(true);
  await nextPage();
  expect(scrolled[0].options).toEqual({ behavior: 'auto', block: 'start' });
});
