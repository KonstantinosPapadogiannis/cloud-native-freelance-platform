import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('react-router-dom');
vi.unmock('axios');
vi.unmock('framer-motion');

vi.mock('@/api/app', () => ({
  getNotificationSettings: vi.fn(() => new Promise(() => {})),
  saveNotificationSettings: vi.fn(),
  getFreelancerStats: vi.fn(),
  getAvailableProjects: vi.fn(),
  applyToProject: vi.fn(),
  getMyApplications: vi.fn(),
  getConversations: vi.fn(),
  getMyProfile: vi.fn(),
  saveMyProfile: vi.fn(),
  uploadAvatar: vi.fn(),
  addPortfolioItem: vi.fn(),
  updatePortfolioItem: vi.fn(),
  deletePortfolioItem: vi.fn(),
}));
vi.mock('@/api/public', () => ({ getCategories: vi.fn() }));

import * as app from '@/api/app';
import { ApiError } from '@/api/client';
import el from '@/i18n/el';
import { getCategories } from '@/api/public';
import Overview from '../Overview';
import FindProjects from '../FindProjects';
import Profile from '../Profile';
import Applications from '../Applications';
import type { Application, Conversation } from '@/api/appTypes';

const m = vi.mocked(app);
const detail = {
  username: 'nikos',
  displayName: 'Νίκος Π.',
  title: 'Developer',
  city: 'Αθήνα',
  hourlyRate: 30,
  avatarUrl: null,
  skills: ['React'],
  categories: ['web'],
  averageRating: null,
  reviewCount: 0,
  bio: 'Hi',
  portfolio: [],
  reviews: [],
};

const wrap = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
  vi.mocked(app.getMyApplications).mockResolvedValue([]);
  vi.mocked(getCategories).mockResolvedValue([{ id: 1, slug: 'web', name: 'Web', freelancerCount: 1 }]);
});

describe('freelancer dashboard', () => {
  it('shows stats from the backend', async () => {
    m.getFreelancerStats.mockResolvedValue({
      activeProjects: 2,
      completedProjects: 5,
      pendingApplications: 3,
      acceptedApplications: 4,
      rejectedApplications: 1,
      successRate: 0.8,
      totalEarnings: 1200,
      averageRating: 4.5,
      reviewCount: 2,
    });
    wrap(<Overview />);
    expect(await screen.findByText('80%')).toBeInTheDocument();
    expect(screen.getByText('4,5')).toBeInTheDocument();
  });

  it('sends an application with a cover letter and validates empty text', async () => {
    m.getAvailableProjects.mockResolvedValue([
      {
        id: 7,
        title: 'Λογότυπο',
        description: 'x',
        budget: 300,
        deadline: '2026-12-30',
        clientUsername: 'maria',
        projectStatus: 'APPROVED',
      },
    ]);
    m.applyToProject.mockResolvedValue();
    wrap(<FindProjects />);
    await userEvent.click(await screen.findByRole('button', { name: 'Κάνε αίτηση' }));
    await userEvent.click(screen.getByRole('button', { name: 'Αποστολή αίτησης' }));
    expect(screen.getByLabelText(el.app.freelancer.coverLetter)).toHaveAccessibleDescription(
      'Γράψε ένα σύντομο μήνυμα.',
    );
    await userEvent.type(screen.getByLabelText('Μήνυμα προς τον πελάτη'), 'Γεια σου');
    await userEvent.click(screen.getByRole('button', { name: 'Αποστολή αίτησης' }));
    await waitFor(() => expect(m.applyToProject).toHaveBeenCalledWith(7, 'Γεια σου'));
    expect(await screen.findByText('Η αίτησή σου στάλθηκε.')).toBeInTheDocument();
  });

  it('uploads an avatar and a portfolio item with an image', async () => {
    m.getMyProfile.mockResolvedValue(detail);
    m.uploadAvatar.mockResolvedValue(detail);
    m.addPortfolioItem.mockResolvedValue({} as never);
    wrap(<Profile />);
    const avatar = (await screen.findAllByLabelText('Αλλαγή φωτογραφίας')).find((e) => e.tagName === 'INPUT')!;
    const png = new File(['x'], 'me.png', { type: 'image/png' });
    await userEvent.upload(avatar, png);
    await waitFor(() => expect(m.uploadAvatar).toHaveBeenCalledWith(png));

    await userEvent.click(await screen.findByRole('button', { name: 'Νέα δουλειά' }));
    const form = within(screen.getByRole('form', { name: 'Νέα δουλειά' }));
    await userEvent.click(form.getByRole('button', { name: 'Αποθήκευση' }));
    expect(form.getByLabelText(el.app.profile.workTitle)).toHaveAccessibleDescription('Συμπλήρωσε τίτλο.');
    await userEvent.type(screen.getByLabelText('Τίτλος', { selector: '#w-title' }), 'Site');
    await userEvent.type(screen.getByLabelText('Ετικέτες'), 'a, b');
    await userEvent.upload(screen.getByLabelText('Εικόνα'), png);
    await userEvent.click(form.getByRole('button', { name: 'Αποθήκευση' }));
    await waitFor(() =>
      expect(m.addPortfolioItem).toHaveBeenCalledWith({ title: 'Site', description: '', tags: ['a', 'b'], image: png }),
    );
  });
});

describe('first profile save with a photo picked beforehand', () => {
  const png = new File(['x'], 'me.png', { type: 'image/png' });

  const pickThenSave = async () => {
    m.getMyProfile.mockRejectedValueOnce(new ApiError('No profile', 404, 'PROFILE_REQUIRED', null));
    m.getMyProfile.mockResolvedValue(detail);
    m.saveMyProfile.mockResolvedValue(detail);
    wrap(<Profile />);
    const input = (await screen.findAllByLabelText('Αλλαγή φωτογραφίας')).find((e) => e.tagName === 'INPUT')!;
    await userEvent.upload(input, png);
    expect(screen.getByText(/θα ανέβει μόλις/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Εμφανιζόμενο όνομα'), 'Νίκος Π.');
    await userEvent.click(screen.getByRole('button', { name: 'Αποθήκευση' }));
    await waitFor(() => expect(m.uploadAvatar).toHaveBeenCalledWith(png));
  };

  it('replaces the pending notice once the photo is uploaded', async () => {
    m.uploadAvatar.mockResolvedValue(detail);
    await pickThenSave();
    expect(await screen.findByText('Η φωτογραφία ενημερώθηκε.')).toBeInTheDocument();
    expect(screen.queryByText(/θα ανέβει μόλις/)).not.toBeInTheDocument();
  });

  it('links to the saved public profile while the photo is still uploading', async () => {
    m.uploadAvatar.mockReturnValue(new Promise(() => {}));
    await pickThenSave();
    expect(screen.getByRole('link', { name: 'Δες το δημόσιο προφίλ σου' })).toHaveAttribute(
      'href',
      '/freelancers/nikos',
    );
  });

  it('shows the backend error when the upload fails', async () => {
    m.uploadAvatar.mockRejectedValue(new Error('Server down'));
    await pickThenSave();
    expect(await screen.findByRole('alert')).toHaveTextContent('Server down');
    expect(screen.queryByText(/θα ανέβει μόλις/)).not.toBeInTheDocument();
    expect(screen.getByText('Το προφίλ αποθηκεύτηκε.')).toBeInTheDocument();
  });
});

describe('new freelancer profile', () => {
  it('offers an empty form, validates the name and creates the profile', async () => {
    m.getMyProfile.mockRejectedValueOnce(new ApiError('No profile', 404, 'PROFILE_REQUIRED', null));
    m.getMyProfile.mockResolvedValue(detail);
    m.saveMyProfile.mockResolvedValue(detail);
    wrap(<Profile />);
    expect(await screen.findByRole('heading', { name: 'Φτιάξε το προφίλ σου' })).toBeInTheDocument();
    expect(screen.getByLabelText('Εμφανιζόμενο όνομα')).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Νέα δουλειά' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Αποθήκευση' }));
    expect(screen.getByLabelText(el.app.profile.displayName)).toHaveAccessibleDescription(
      'Συμπλήρωσε εμφανιζόμενο όνομα.',
    );
    expect(m.saveMyProfile).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText('Εμφανιζόμενο όνομα'), '  Νίκος Π.  ');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Web' }));
    await userEvent.click(screen.getByRole('button', { name: 'Αποθήκευση' }));
    await waitFor(() =>
      expect(m.saveMyProfile).toHaveBeenCalledWith({
        displayName: 'Νίκος Π.',
        title: '',
        city: '',
        hourlyRate: null,
        bio: '',
        skills: [],
        categories: ['web'],
      }),
    );
    expect(await screen.findByRole('button', { name: 'Νέα δουλειά' })).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/freelancers/nikos');
    expect(m.uploadAvatar).not.toHaveBeenCalled();
  });
});

describe('project search', () => {
  const project = (id: number, title: string, description: string, extra: object) => ({
    id,
    title,
    description,
    budget: 300,
    deadline: '2026-12-30',
    projectStatus: 'APPROVED' as const,
    ...extra,
  });

  it('filters by title, description and client, ignoring case and outer spaces', async () => {
    m.getAvailableProjects.mockResolvedValue([
      project(1, 'Λογότυπο', 'Για καφετέρια', { clientUsername: 'maria' }),
      project(2, 'Ιστοσελίδα', 'Με React', { client_username: 'giorgos' }),
    ]);
    wrap(<FindProjects />);
    const search = await screen.findByRole('searchbox');
    const shown = () => screen.queryAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(screen.getByText('2 συνολικά')).toBeInTheDocument();

    for (const [query, title] of [
      ['  ΛΟΓΌ  ', 'Λογότυπο'],
      ['react', 'Ιστοσελίδα'],
      ['Giorgos', 'Ιστοσελίδα'],
      ['maria', 'Λογότυπο'],
    ]) {
      await userEvent.clear(search);
      await userEvent.type(search, query);
      expect(shown()).toEqual([title]);
      expect(screen.getByText('1 από 2')).toBeInTheDocument();
    }

    await userEvent.clear(search);
    await userEvent.type(search, 'zzz');
    expect(screen.getByText('Κανένα αποτέλεσμα για αυτά τα φίλτρα.')).toBeInTheDocument();
    expect(screen.getByText('0 από 2')).toBeInTheDocument();

    await userEvent.clear(search);
    expect(shown()).toEqual(['Λογότυπο', 'Ιστοσελίδα']);
  });
});

describe('load failures', () => {
  const open = {
    id: 7,
    title: 'Λογότυπο',
    description: 'x',
    budget: 300,
    deadline: '2026-12-30',
    projectStatus: 'APPROVED' as const,
  };

  it('warns when own applications cannot load but still allows applying', async () => {
    m.getAvailableProjects.mockResolvedValue([open]);
    m.getMyApplications.mockRejectedValueOnce(new Error('down'));
    wrap(<FindProjects />);
    expect(await screen.findByRole('alert')).toHaveTextContent(el.app.freelancer.applicationsFailed);
    expect(screen.getByRole('button', { name: el.app.freelancer.apply })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: el.states.retry }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('retries the categories on the profile', async () => {
    m.getMyProfile.mockResolvedValue(detail);
    vi.mocked(getCategories).mockRejectedValueOnce(new Error('down'));
    wrap(<Profile />);
    expect(await screen.findByRole('alert')).toHaveTextContent(el.app.profile.categoriesFailed);
    await userEvent.click(screen.getByRole('button', { name: el.states.retry }));
    expect(await screen.findByRole('checkbox', { name: 'Web' })).toBeChecked();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('disables delete while the portfolio item is being removed', async () => {
    const work = { id: 3, title: 'Αφίσα', description: '', tags: [], imageUrl: null } as never;
    m.getMyProfile.mockResolvedValue({ ...detail, portfolio: [work] });
    let fail: (e: Error) => void = () => {};
    m.deletePortfolioItem.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    wrap(<Profile />);
    const remove = await screen.findByRole('button', { name: el.app.delete });
    await userEvent.click(remove);
    expect(remove).toBeDisabled();
    fail(new Error('Server down'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Server down');
    expect(remove).toBeEnabled();
  });
});

describe('chat from the freelancer applications', () => {
  it('links only to conversations that exist', async () => {
    const application = (id: number, projectTitle: string): Application => ({
      id,
      projectTitle,
      project_id: id,
      projectStatus: 'APPROVED',
      cover_letter: null,
      applicationStatus: 'WAITING',
      freelancer: 'nikos',
      created_at: null,
      cvFilePath: null,
    });
    m.getMyApplications.mockResolvedValue([application(1, 'Με μήνυμα'), application(2, 'Χωρίς μήνυμα')]);
    m.getConversations.mockResolvedValue([{ projectId: 1, freelancerUsername: 'nikos' } as Conversation]);
    wrap(<Applications />);
    const link = await screen.findByRole('link', { name: el.app.messenger.openChatAbout('Με μήνυμα') });
    expect(link).toHaveAttribute('href', '/freelancer/messages?project=1&freelancer=nikos');
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });
});
