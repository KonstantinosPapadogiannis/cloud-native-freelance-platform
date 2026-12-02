import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('react-router-dom');
vi.unmock('axios');
vi.unmock('framer-motion');

vi.mock('@/api/app', () => ({
  getMyProjects: vi.fn(),
  createProject: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
  completeProject: vi.fn(),
  uploadProjectImage: vi.fn(),
  removeProjectImage: vi.fn(),
}));

import * as app from '@/api/app';
import Projects from '../Projects';

const m = vi.mocked(app);
const png = () => new File([new Uint8Array([1, 2, 3])], 'cover.png', { type: 'image/png' });
const stored = {
  id: 7,
  title: 'Site',
  description: 'd',
  budget: 100,
  deadline: '2027-01-01',
  projectStatus: 'PENDING' as const,
};

async function fillNewProject() {
  await userEvent.click(await screen.findByRole('button', { name: 'Νέο project' }));
  await userEvent.type(screen.getByLabelText('Τίτλος'), 'Site');
  await userEvent.type(screen.getByLabelText('Περιγραφή'), 'Φτιάξε ένα site');
  await userEvent.type(screen.getByLabelText(/Budget|Προϋπολογισμός/), '100');
  await userEvent.type(screen.getByLabelText('Προθεσμία'), '2027-01-01');
}

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
  m.getMyProjects.mockResolvedValue([]);
  m.createProject.mockResolvedValue(stored);
});

describe('project form image', () => {
  it('creates a project without touching the image endpoints', async () => {
    render(
      <MemoryRouter>
        <Projects />
      </MemoryRouter>,
    );
    await fillNewProject();
    await userEvent.click(screen.getByRole('button', { name: 'Δημοσίευση' }));
    expect(await screen.findByText(/αποθηκεύτηκε/i)).toBeInTheDocument();
    expect(m.createProject).toHaveBeenCalledTimes(1);
    expect(m.uploadProjectImage).not.toHaveBeenCalled();
    expect(m.removeProjectImage).not.toHaveBeenCalled();
  });

  it('creates first, then uploads the chosen image to the new project', async () => {
    m.uploadProjectImage.mockResolvedValue({ ...stored, imageUrl: '/api/public/media/img-1.png' });
    render(
      <MemoryRouter>
        <Projects />
      </MemoryRouter>,
    );
    await fillNewProject();
    await userEvent.upload(screen.getByLabelText('Φωτογραφία αγγελίας (προαιρετικά)'), png());
    expect(screen.getByRole('img', { name: /Φωτογραφία της αγγελίας/ })).toHaveAttribute('src', 'blob:preview');
    await userEvent.click(screen.getByRole('button', { name: 'Δημοσίευση' }));
    await screen.findByText(/αποθηκεύτηκε/i);
    expect(m.uploadProjectImage).toHaveBeenCalledWith(7, expect.any(File));
    expect(m.createProject.mock.invocationCallOrder[0]).toBeLessThan(m.uploadProjectImage.mock.invocationCallOrder[0]);
  });

  it('says the project was saved when the upload fails, and retries only the image', async () => {
    m.uploadProjectImage.mockRejectedValueOnce(new Error('Storage down')).mockResolvedValueOnce(stored);
    render(
      <MemoryRouter>
        <Projects />
      </MemoryRouter>,
    );
    await fillNewProject();
    await userEvent.upload(screen.getByLabelText('Φωτογραφία αγγελίας (προαιρετικά)'), png());
    await userEvent.click(screen.getByRole('button', { name: 'Δημοσίευση' }));
    const alerts = await screen.findAllByRole('alert');
    expect(alerts.map((a) => a.textContent).join(' ')).toContain(
      'Το project αποθηκεύτηκε, αλλά η φωτογραφία δεν ανέβηκε.',
    );
    expect(screen.getByLabelText('Τίτλος')).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Επανάληψη ανεβάσματος' }));
    expect(await screen.findByText('Το project αποθηκεύτηκε.')).toBeInTheDocument();
    expect(m.createProject).toHaveBeenCalledTimes(1);
    expect(m.uploadProjectImage).toHaveBeenCalledTimes(2);
  });

  it('rejects a wrong file type before any request', async () => {
    render(
      <MemoryRouter>
        <Projects />
      </MemoryRouter>,
    );
    await fillNewProject();
    const user = userEvent.setup({ applyAccept: false });
    await user.upload(
      screen.getByLabelText('Φωτογραφία αγγελίας (προαιρετικά)'),
      new File(['x'], 'a.gif', { type: 'image/gif' }),
    );
    const form = screen.getByRole('form');
    expect(await within(form).findByRole('alert')).toHaveTextContent('Επιτρέπονται μόνο εικόνες');
    expect(m.uploadProjectImage).not.toHaveBeenCalled();
  });

  it('removes the stored image of an existing project on save', async () => {
    m.getMyProjects.mockResolvedValue([{ ...stored, imageUrl: '/api/public/media/img-1.png' }]);
    m.updateProject.mockResolvedValue(undefined);
    m.removeProjectImage.mockResolvedValue(stored);
    render(
      <MemoryRouter>
        <Projects />
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Επεξεργασία' }));
    await userEvent.click(screen.getByRole('button', { name: 'Αφαίρεση φωτογραφίας' }));
    await userEvent.click(screen.getByRole('button', { name: 'Αποθήκευση' }));
    await screen.findByText(/αποθηκεύτηκε/i);
    expect(m.removeProjectImage).toHaveBeenCalledWith(7);
  });
});

describe('editing from the list', () => {
  it('brings the form into view with the title focused, even when the list is scrolled down', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    m.getMyProjects.mockResolvedValue([stored]);
    render(
      <MemoryRouter>
        <Projects />
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Επεξεργασία' }));
    const form = screen.getByRole('form', { name: 'Επεξεργασία project' });
    expect(scroll).toHaveBeenCalled();
    expect(form.contains(scroll.mock.contexts[0] as Node)).toBe(true);
    expect(screen.getByLabelText('Τίτλος')).toHaveFocus();
    expect(screen.getByLabelText('Τίτλος')).toHaveValue('Site');
  });
});
