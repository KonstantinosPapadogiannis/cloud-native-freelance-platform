import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MailSummary } from '@/api/appTypes';
import type { Page } from '@/api/types';
import { ApiError } from '@/api/ApiError';
import el from '@/i18n/el';

vi.unmock('react-router-dom');
vi.unmock('axios');
vi.unmock('framer-motion');

vi.mock('@/api/app', () => ({ getMails: vi.fn() }));

import * as app from '@/api/app';
import Emails from '../Emails';

const m = vi.mocked(app);
const f = el.app.admin.filters;
const FIRST = { status: '', recipient: '', type: '', page: 0, size: 20 };
const EMPTY = 'Δεν έχει σταλεί ακόμη κανένα email.';

const mail = (id: number, over: Partial<MailSummary> = {}): MailSummary => ({
  id,
  recipient: `reader${id}@example.test`,
  subject: `Θέμα ${id}`,
  mailType: 'VERIFICATION',
  sentAt: '2026-12-02T08:00:00Z',
  sent: true,
  ...over,
});

const page = (items: MailSummary[], over: Partial<Page<MailSummary>> = {}): Page<MailSummary> => ({
  items,
  page: 0,
  size: 20,
  total: items.length,
  totalPages: items.length > 0 ? 1 : 0,
  ...over,
});

const open = () =>
  render(
    <MemoryRouter>
      <Emails />
    </MemoryRouter>,
  );

describe('admin email history', () => {
  beforeEach(() => m.getMails.mockReset());
  afterEach(() => vi.useRealTimers());

  it('rendersTheHistory', async () => {
    m.getMails.mockResolvedValue(
      page([
        mail(1, {
          recipient: 'maria@example.test',
          subject: 'Νέος κωδικός για το ErgoHub',
          mailType: 'PASSWORD_RESET',
          sent: false,
        }),
      ]),
    );
    open();

    const row = (await screen.findByText('maria@example.test')).closest('tr')!;
    expect(within(row).getByText('Νέος κωδικός για το ErgoHub')).toBeInTheDocument();
    expect(within(row).getByText('Επαναφορά κωδικού')).toBeInTheDocument();
    expect(within(row).getByText('Απέτυχε')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Παραλήπτης' })).toBeInTheDocument();
    expect(screen.getByText('1 email')).toBeInTheDocument();
    expect(m.getMails).toHaveBeenCalledTimes(1);
    expect(m.getMails).toHaveBeenCalledWith(FIRST);
  });

  it('filterChangeGoesBackToFirstPage', async () => {
    m.getMails.mockResolvedValue(page([mail(1)], { total: 41, totalPages: 3 }));
    const user = userEvent.setup();
    open();
    await screen.findByText('reader1@example.test');

    await user.click(screen.getByRole('button', { name: el.app.pager.next }));
    await user.click(await screen.findByRole('button', { name: el.app.pager.next }));
    await waitFor(() => expect(m.getMails).toHaveBeenLastCalledWith({ ...FIRST, page: 2 }));

    await user.selectOptions(screen.getByLabelText(f.status), 'Απέτυχαν');
    await waitFor(() => expect(m.getMails).toHaveBeenLastCalledWith({ ...FIRST, status: 'failed', page: 0 }));
  });

  it('typeFilterUsesShortLabels', async () => {
    m.getMails.mockResolvedValue(page([mail(1, { mailType: 'SECURITY_NOTIFICATION' })]));
    open();
    const row = (await screen.findByText('reader1@example.test')).closest('tr')!;

    const typeFilter = screen.getByLabelText(f.type);
    expect(within(typeFilter).getByRole('option', { name: 'Ασφάλεια' })).toBeInTheDocument();
    expect(within(typeFilter).queryByRole('option', { name: 'Ειδοποίηση ασφαλείας' })).toBeNull();
    expect(within(typeFilter).getByRole('option', { name: 'Λογαριασμός' })).toBeInTheDocument();
    expect(within(typeFilter).queryByRole('option', { name: 'Κατάσταση λογαριασμού' })).toBeNull();
    expect(within(row).getByText('Ειδοποίηση ασφαλείας')).toBeInTheDocument();
  });

  it('searchWaitsForTyping', async () => {
    vi.useFakeTimers();
    m.getMails.mockResolvedValue(page([mail(1)]));
    open();
    await act(async () => {});
    expect(m.getMails).toHaveBeenCalledTimes(1);

    const search = screen.getByRole('searchbox');
    for (const typed of ['r', 're', 'rea', 'read', 'reade', 'reader']) {
      fireEvent.change(search, { target: { value: typed } });
      await act(async () => vi.advanceTimersByTime(100));
    }
    await act(async () => vi.advanceTimersByTime(199));
    expect(m.getMails).toHaveBeenCalledTimes(1);

    await act(async () => vi.advanceTimersByTime(1));
    expect(m.getMails).toHaveBeenCalledTimes(2);
    expect(m.getMails).toHaveBeenLastCalledWith({ ...FIRST, recipient: 'reader' });
  });

  it('emptyStatesDiffer', async () => {
    m.getMails.mockResolvedValue(page([]));
    const user = userEvent.setup();
    open();
    expect(await screen.findByText(EMPTY)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(f.type), 'Επαναφορά κωδικού');

    expect(await screen.findByText(f.noMatches)).toBeInTheDocument();
    expect(screen.queryByText(EMPTY)).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toBeInTheDocument();
    expect(m.getMails).toHaveBeenLastCalledWith({ ...FIRST, type: 'PASSWORD_RESET' });
  });

  it('showsTheErrorState', async () => {
    m.getMails.mockRejectedValueOnce(new ApiError(el.errors.byStatus[500], 500, null, null));
    m.getMails.mockResolvedValue(page([mail(1)]));
    const user = userEvent.setup();
    open();

    expect(await screen.findByText(el.errors.byStatus[500])).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: el.states.retry }));
    expect(await screen.findByText('reader1@example.test')).toBeInTheDocument();
  });
});
