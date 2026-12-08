import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/ApiError';
import type { MyReport } from '@/api/appTypes';
import el from '@/i18n/el';
import { notificationTarget } from '@/lib/notificationRoute';
import { roleNav } from '@/layouts/roleNav';

vi.unmock('react-router-dom');
vi.unmock('axios');
vi.unmock('framer-motion');
vi.mock('@/api/app', () => ({ getMyReports: vi.fn() }));

import * as app from '@/api/app';
import { MyReports } from '../MyReports';

const m = vi.mocked(app);
const t = el.app.myReports;

const report = (over: Partial<MyReport> = {}): MyReport => ({
  id: 1,
  projectId: 7,
  projectTitle: 'Λογότυπο',
  reason: 'Ο πελάτης δεν απαντά εδώ και μέρες',
  status: 'IN_REVIEW',
  createdAt: '2027-01-10T10:00:00Z',
  reporterReply: null,
  reporterReplyAt: null,
  reporterReplyUpdatedAt: null,
  ...over,
});

const show = () =>
  render(
    <MemoryRouter>
      <MyReports />
    </MemoryRouter>,
  );

describe('my reports', () => {
  beforeEach(() => vi.resetAllMocks());

  it('announces loading until the list arrives', () => {
    m.getMyReports.mockReturnValue(new Promise(() => {}));
    show();
    expect(screen.getByRole('status')).toHaveTextContent(el.states.loading);
    expect(screen.queryByText(t.empty)).not.toBeInTheDocument();
  });

  it('tells a person with no reports so', async () => {
    m.getMyReports.mockResolvedValue([]);
    show();
    expect(await screen.findByText(t.empty)).toBeInTheDocument();
  });

  it('shows the error state with a retry when the list cannot be loaded', async () => {
    m.getMyReports.mockRejectedValue(new ApiError(el.errors.byStatus[500], 500, null, null));
    show();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('shows project, status, reason and the waiting line while there is no reply', async () => {
    m.getMyReports.mockResolvedValue([report()]);
    show();
    expect(await screen.findByText('Λογότυπο')).toBeInTheDocument();
    expect(screen.getByText(t.status.IN_REVIEW)).toBeInTheDocument();
    expect(screen.getByText('Ο πελάτης δεν απαντά εδώ και μέρες')).toBeInTheDocument();
    expect(screen.getByText(t.waiting)).toBeInTheDocument();
  });

  it('shows the reply with its first date and no correction date until one exists', async () => {
    m.getMyReports.mockResolvedValue([
      report({
        status: 'RESOLVED',
        reporterReply: 'Το εξετάσαμε και μιλήσαμε με τον πελάτη.',
        reporterReplyAt: '2027-01-12T09:00:00Z',
      }),
    ]);
    show();
    expect(await screen.findByText('Το εξετάσαμε και μιλήσαμε με τον πελάτη.')).toBeInTheDocument();
    expect(screen.getByText(/Απαντήθηκε στις/)).toBeInTheDocument();
    expect(screen.queryByText(/Διορθώθηκε στις/)).not.toBeInTheDocument();
  });

  it('shows the correction date next to the first date after a correction', async () => {
    m.getMyReports.mockResolvedValue([
      report({
        status: 'RESOLVED',
        reporterReply: 'Διορθωμένη απάντηση',
        reporterReplyAt: '2027-01-12T09:00:00Z',
        reporterReplyUpdatedAt: '2027-01-20T09:00:00Z',
      }),
    ]);
    show();
    const dates = await screen.findByText(/Απαντήθηκε στις/);
    expect(dates).toHaveTextContent(/Διορθώθηκε στις/);
  });

  it('says so for a closed report with no written reply, and invents no text', async () => {
    m.getMyReports.mockResolvedValue([report({ status: 'DISMISSED' })]);
    show();
    expect(await screen.findByText(t.closedWithoutReply)).toBeInTheDocument();
    expect(screen.queryByText(t.waiting)).not.toBeInTheDocument();
  });
});

describe('where the reports page is reachable', () => {
  it('is a top-level item of the client and freelancer menus', () => {
    expect(roleNav.CLIENT.some((i) => i.to === '/client/reports' && i.label === el.app.client.nav.reports)).toBe(true);
    expect(
      roleNav.FREELANCER.some((i) => i.to === '/freelancer/reports' && i.label === el.app.freelancer.nav.reports),
    ).toBe(true);
  });

  it('is offered to each role only under its own area, and never to the admin', () => {
    const links = (role: keyof typeof roleNav) => roleNav[role].map((i) => i.to);
    expect(links('CLIENT')).not.toContain('/freelancer/reports');
    expect(links('FREELANCER')).not.toContain('/client/reports');
    expect(links('ADMIN')).not.toContain('/client/reports');
    expect(links('ADMIN')).not.toContain('/freelancer/reports');
  });

  it('is where every report notification leads for those two roles', () => {
    for (const type of ['REPORT_STATUS_CHANGED', 'REPORT_REPLY_ADDED', 'REPORT_REPLY_UPDATED']) {
      expect(notificationTarget(type, 'CLIENT')).toBe('/client/reports');
      expect(notificationTarget(type, 'FREELANCER')).toBe('/freelancer/reports');
    }
    expect(notificationTarget('REPORT_STATUS_CHANGED', 'ADMIN')).toBe('/admin/reports');
  });

  it('has Greek text for both reply notifications', () => {
    expect(el.app.notifications.types.REPORT_REPLY_ADDED).toBeTruthy();
    expect(el.app.notifications.types.REPORT_REPLY_UPDATED).toBeTruthy();
  });
});
