import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('react-router-dom');
vi.unmock('axios');
vi.unmock('framer-motion');

vi.mock('@/api/app', () => ({
  getNotificationSettings: vi.fn(() => new Promise(() => {})),
  saveNotificationSettings: vi.fn(),
  getConversations: vi.fn(async () => []),
  getMyApplications: vi.fn(),
  applyToProject: vi.fn(),
  downloadCv: vi.fn(),
  updatePortfolioItem: vi.fn(),
  getAvailableProjects: vi.fn(),
  getApplicationsToMyProjects: vi.fn(),
  getAllProjects: vi.fn(),
  getReports: vi.fn(),
  getMyProjects: vi.fn(),
  getMyProfile: vi.fn(),
  postReview: vi.fn(),
  submitReport: vi.fn(),
}));
vi.mock('@/api/public', () => ({ getCategories: vi.fn() }));

import el from '@/i18n/el';
import * as app from '@/api/app';
import { getCategories } from '@/api/public';
import { ReasonForm } from '../ReasonForm';
import { ProjectTools } from '../ProjectTools';
import { ImageField } from '../ImageField';
import FindProjects from '@/pages/freelancer/FindProjects';
import Profile from '@/pages/freelancer/Profile';
import ClientProjects from '@/pages/client/Projects';
import Applications from '@/pages/client/Applications';
import AdminProjects from '@/pages/admin/Projects';
import Reports from '@/pages/admin/Reports';

const m = vi.mocked(app);
const project = {
  id: 7,
  title: 'Site',
  description: 'd',
  budget: 100,
  deadline: '2027-01-01',
  projectStatus: 'PENDING' as const,
};
const wrap = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);
const button = (name: string) => screen.findByRole('button', { name });

function expectInvalid(field: HTMLElement, message: string) {
  expect(field).toHaveAttribute('aria-invalid', 'true');
  expect(field).toHaveAccessibleDescription(message);
  expect(field).toHaveFocus();
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCategories).mockResolvedValue([]);
  m.getMyApplications.mockResolvedValue([]);
  m.getAvailableProjects.mockResolvedValue([project]);
});

describe('reason form', () => {
  function Host() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>open</button>
        {open && <ReasonForm label="Why" submitLabel="Send" onCancel={() => setOpen(false)} onSubmit={vi.fn()} />}
      </>
    );
  }

  it('focuses its field on open and returns focus to the opener on close', async () => {
    render(<Host />);
    await userEvent.click(await button('open'));
    expect(screen.getByLabelText('Why')).toHaveFocus();
    await userEvent.click(await button(el.app.cancel));
    expect(await button('open')).toHaveFocus();
  });

  it('marks an empty reason invalid and describes it', async () => {
    render(<Host />);
    await userEvent.click(await button('open'));
    await userEvent.click(await button('Send'));
    expectInvalid(screen.getByLabelText('Why'), el.app.admin.reasonRequired);
  });

  it('gives two forms distinct field ids', () => {
    const form = (label: string) => (
      <ReasonForm label={label} submitLabel={label} onCancel={vi.fn()} onSubmit={vi.fn()} />
    );
    render(
      <>
        {form('One')}
        {form('Two')}
      </>,
    );
    const id = (name: string) => screen.getByRole('textbox', { name }).id;
    expect(id('One')).not.toBe(id('Two'));
  });
});

describe('apply form', () => {
  it('manages focus and marks an empty cover letter invalid', async () => {
    wrap(<FindProjects />);
    const opener = await button(el.app.freelancer.apply);
    await userEvent.click(opener);
    const field = screen.getByLabelText(el.app.freelancer.coverLetter);
    expect(field).toHaveFocus();
    await userEvent.click(await button(el.app.freelancer.applySend));
    expectInvalid(field, el.app.freelancer.coverRequired);
    await userEvent.click(await button(el.app.cancel));
    expect(opener).toHaveFocus();
  });
});

describe('apply form after sending', () => {
  it('moves focus to the confirmation that replaces the opener', async () => {
    m.applyToProject.mockResolvedValue(undefined as never);
    wrap(<FindProjects />);
    await userEvent.click(await button(el.app.freelancer.apply));
    await userEvent.type(screen.getByLabelText(el.app.freelancer.coverLetter), 'Hi');
    await userEvent.click(await button(el.app.freelancer.applySend));
    expect(await screen.findByText(el.app.freelancer.applyDone)).toHaveFocus();
  });
});

describe('project tools', () => {
  it('moves focus between the forms and marks an empty report invalid', async () => {
    wrap(<ProjectTools projectId={7} canReview />);
    await userEvent.click(await button(el.app.tools.review));
    expect(screen.getByLabelText(el.app.tools.rating)).toHaveFocus();
    await userEvent.click(await button(el.app.tools.report));
    const field = screen.getByLabelText(el.app.tools.reason);
    expect(field).toHaveFocus();
    await userEvent.click(await button(el.app.tools.reportSend));
    expectInvalid(field, el.app.tools.reasonRequired);
    await userEvent.click(await button(el.app.tools.report));
    expect(await button(el.app.tools.report)).toHaveFocus();
  });

  it('tells the reporter that admins can read the conversation while the report is open', async () => {
    wrap(<ProjectTools projectId={7} canReview />);
    await userEvent.click(await button(el.app.tools.report));
    expect(screen.getByText(el.app.tools.reportPrivacy)).toBeInTheDocument();
    expect(el.app.tools.reportPrivacy).toBe(
      'Όσο η αναφορά είναι ανοιχτή, οι διαχειριστές μπορούν να διαβάσουν τη συνομιλία σου για αυτό το project και να ανοίξουν τα αρχεία της.',
    );
    expect(screen.getByLabelText(el.app.tools.reason)).toHaveAccessibleDescription(el.app.tools.reportPrivacy);
  });

  it('returns focus to the opener after a review is sent', async () => {
    m.postReview.mockResolvedValue(undefined as never);
    wrap(<ProjectTools projectId={7} canReview />);
    await userEvent.click(await button(el.app.tools.review));
    await userEvent.click(await button(el.app.tools.reviewSend));
    expect(await button(el.app.tools.review)).toHaveFocus();
  });
});

describe('client project form', () => {
  const t = el.app.client;
  beforeEach(() => m.getMyProjects.mockResolvedValue([project]));
  afterEach(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false });
  });

  it('returns focus to the button that opened it', async () => {
    wrap(<ClientProjects />);
    await userEvent.click(await button(el.app.edit));
    await userEvent.click(await button(el.app.cancel));
    expect(await button(el.app.edit)).toHaveFocus();
    await userEvent.click(await button(t.newProject));
    await userEvent.click(await button(el.app.cancel));
    expect(await button(t.newProject)).toHaveFocus();
  });

  it('marks each invalid field in turn', async () => {
    wrap(<ClientProjects />);
    await userEvent.click(await button(t.newProject));
    const publish = await button(t.publish);
    await userEvent.click(publish);
    expectInvalid(screen.getByLabelText(t.fTitle), t.titleRequired);
    await userEvent.type(screen.getByLabelText(t.fTitle), 'Site');
    await userEvent.click(publish);
    expectInvalid(screen.getByLabelText(t.fDescription), t.descriptionRequired);
    expect(screen.getByLabelText(t.fTitle)).not.toHaveAttribute('aria-invalid', 'true');
    await userEvent.type(screen.getByLabelText(t.fDescription), 'd');
    await userEvent.click(publish);
    expectInvalid(screen.getByLabelText(t.fBudget), t.budgetInvalid);
    await userEvent.type(screen.getByLabelText(t.fBudget), '100');
    await userEvent.click(publish);
    expectInvalid(screen.getByLabelText(t.fDeadline), t.deadlineRequired);
  });

  it.each([
    [true, 'auto'],
    [false, 'smooth'],
  ])('scrolls into view respecting reduced motion (%s)', async (reduced, behavior) => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: reduced });
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    wrap(<ClientProjects />);
    await userEvent.click(await button(t.newProject));
    expect(scroll).toHaveBeenCalledWith({ behavior, block: 'start' });
  });
});

describe('freelancer profile forms', () => {
  const t = el.app.profile;
  beforeEach(() => {
    m.getMyProfile.mockResolvedValue({
      username: 'nikos',
      displayName: '',
      title: null,
      city: null,
      hourlyRate: null,
      avatarUrl: null,
      skills: [],
      categories: [],
      averageRating: null,
      reviewCount: 0,
      bio: null,
      reviews: [],
      portfolio: [{ id: 3, title: 'Αφίσα', description: '', tags: [], imageUrl: null }],
    } as never);
  });

  const workTitle = () =>
    within(screen.getByRole('form', { name: new RegExp(`${t.addWork}|${t.editWork}`) })).getByLabelText(t.workTitle);

  it('marks a missing display name invalid', async () => {
    wrap(<Profile />);
    const name = await screen.findByLabelText(t.displayName);
    await userEvent.click(screen.getAllByRole('button', { name: el.app.save })[0]);
    expectInvalid(name, t.nameRequired);
  });

  it('manages focus in the portfolio form and marks a missing title invalid', async () => {
    wrap(<Profile />);
    for (const opener of [t.addWork, el.app.edit]) {
      await userEvent.click(await button(opener));
      expect(workTitle()).toHaveFocus();
      await userEvent.click(await button(el.app.cancel));
      expect(await button(opener)).toHaveFocus();
    }
    await userEvent.click(await button(t.addWork));
    await userEvent.click(screen.getAllByRole('button', { name: el.app.save })[1]);
    expectInvalid(workTitle(), t.workTitleRequired);
  });

  it('keeps focus on the edited item after saving', async () => {
    m.updatePortfolioItem.mockResolvedValue(undefined as never);
    wrap(<Profile />);
    await userEvent.click(await button(el.app.edit));
    await userEvent.click(screen.getAllByRole('button', { name: el.app.save })[1]);
    await screen.findByText(t.workSaved);
    expect(await button(el.app.edit)).toHaveFocus();
  });

  it('has one tab stop for the avatar upload', async () => {
    wrap(<Profile />);
    const input = await screen.findByLabelText(t.avatarChange, { selector: 'input' });
    expect(input).toHaveAttribute('tabindex', '-1');
    expect(input).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('cover image field', () => {
  it('has one tab stop', () => {
    render(
      <ImageField
        current={null}
        file={null}
        removed={false}
        alt=""
        onPick={vi.fn()}
        onRemoveStored={vi.fn()}
        onError={vi.fn()}
      />,
    );
    const input = screen.getByLabelText(el.app.client.fImage, { selector: 'input' });
    expect(input).toHaveAttribute('tabindex', '-1');
    expect(input).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('controls name their item', () => {
  it('approve and reject on a client application', async () => {
    m.getApplicationsToMyProjects.mockResolvedValue([
      {
        id: 1,
        project_id: 7,
        projectTitle: 'Site',
        freelancer: 'maria',
        applicationStatus: 'WAITING',
        cvFilePath: 'cv.pdf',
      } as never,
    ]);
    wrap(<Applications />);
    const t = el.app.client;
    expect(await button(t.approveFor('maria', 'Site'))).toHaveTextContent(t.approve);
    expect(await button(t.rejectFor('maria', 'Site'))).toHaveTextContent(t.reject);
  });

  it('approve and reject on an admin project, switching the reason form between them', async () => {
    m.getAllProjects.mockResolvedValue([project]);
    wrap(<AdminProjects />);
    const t = el.app.admin;
    await userEvent.click(await button(t.approveProjectFor('Site')));
    await userEvent.click(await button(t.denyProjectFor('Site')));
    expect(screen.getByRole('textbox', { name: new RegExp('^' + t.reasonLabel.slice(0, 5)) })).toHaveFocus();
    await userEvent.click(await button(el.app.cancel));
    expect(await button(t.denyProjectFor('Site'))).toHaveFocus();
  });

  it('labels the report status select', async () => {
    m.getReports.mockResolvedValue([
      {
        id: 1,
        projectTitle: 'Site',
        reporterUsername: 'maria',
        description: 'x',
        status: 'PENDING',
        createdAt: '2027-01-01',
      } as never,
    ]);
    wrap(<Reports />);
    const selects = await screen.findAllByRole('combobox', { name: el.app.admin.reportStatusFor('Site') });
    expect(selects).toHaveLength(1);
  });
});
