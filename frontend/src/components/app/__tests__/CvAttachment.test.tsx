import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('react-router-dom');
vi.unmock('axios');

vi.mock('@/api/app', () => ({
  getConversations: vi.fn(async () => []),
  getMyApplications: vi.fn(),
  getApplicationsToMyProjects: vi.fn(),
  decideApplication: vi.fn(),
  fetchCv: vi.fn(),
  downloadCv: vi.fn(),
  saveFile: vi.fn(),
}));

import * as app from '@/api/app';
import el from '@/i18n/el';
import ClientApplications from '@/pages/client/Applications';
import FreelancerApplications from '@/pages/freelancer/Applications';

const m = vi.mocked(app);
const t = el.app.cv;
const application = {
  id: 1,
  project_id: 7,
  projectTitle: 'Site',
  freelancer: 'maria',
  applicationStatus: 'WAITING',
  cvFilePath: 'maria/7/ab.PDF',
} as never;

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => 'blob:cv');
  URL.revokeObjectURL = vi.fn();
});

describe.each([
  ['the project client', ClientApplications, m.getApplicationsToMyProjects, 'maria, «Site»'],
  ['the freelancer who sent it', FreelancerApplications, m.getMyApplications, '«Site»'],
])('a sent CV, seen by %s', (_who, Page, list, subject) => {
  const show = () =>
    render(
      <MemoryRouter>
        <Page />
      </MemoryRouter>,
    );
  beforeEach(() => list.mockResolvedValue([application]));

  it('previews the stored file', async () => {
    m.fetchCv.mockResolvedValue(new Blob(['x']));
    show();
    const preview = await screen.findByRole('button', { name: t.previewFor(subject) });
    expect(preview).toHaveTextContent(t.preview);
    expect(m.fetchCv).not.toHaveBeenCalled();
    await userEvent.click(preview);
    expect(screen.getByRole('dialog', { name: 'cv-maria.pdf' })).toBeInTheDocument();
    expect(await screen.findByTitle(t.document('cv-maria.pdf'))).toBeInTheDocument();
    expect(m.fetchCv).toHaveBeenCalledWith(1);
  });

  it('downloads it under the extension it was uploaded with', async () => {
    m.downloadCv.mockResolvedValue(undefined);
    show();
    await userEvent.click(await screen.findByRole('button', { name: t.downloadFor(subject) }));
    expect(m.downloadCv).toHaveBeenCalledWith(1, 'cv-maria.pdf');
  });

  it('says why a download failed', async () => {
    m.downloadCv.mockRejectedValue(new Error('Δεν έχεις πρόσβαση'));
    show();
    await userEvent.click(await screen.findByRole('button', { name: t.downloadFor(subject) }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Δεν έχεις πρόσβαση');
  });

  it('offers nothing when no CV was attached', async () => {
    list.mockResolvedValue([{ ...(application as object), cvFilePath: null } as never]);
    show();
    expect(await screen.findByText('Site')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.previewFor(subject) })).not.toBeInTheDocument();
    expect(screen.queryByText(t.label)).not.toBeInTheDocument();
  });
});
