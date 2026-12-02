import { fireEvent, render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('react-router-dom');
vi.unmock('axios');
vi.unmock('framer-motion');

vi.mock('@/api/app', () => ({
  getAvailableProjects: vi.fn(),
  getConversations: vi.fn(async () => []),
  getMyApplications: vi.fn(),
  applyToProject: vi.fn(),
  saveFile: vi.fn(),
}));

import * as app from '@/api/app';
import { ApiError } from '@/api/client';
import el from '@/i18n/el';
import { errorMessage } from '@/i18n/errors';
import FindProjects from '../FindProjects';

const m = vi.mocked(app);
const t = el.app.freelancer;
const file = (name: string, bytes = 4) => new File([new Uint8Array(bytes)], name);

beforeEach(() => {
  vi.clearAllMocks();
  m.getMyApplications.mockResolvedValue([]);
  m.getAvailableProjects.mockResolvedValue([
    {
      id: 7,
      title: 'Site',
      description: 'x',
      budget: 300,
      deadline: '2026-12-30',
      clientUsername: 'maria',
      projectStatus: 'APPROVED',
    },
  ]);
  m.applyToProject.mockResolvedValue();
});

async function open() {
  render(
    <MemoryRouter>
      <FindProjects />
    </MemoryRouter>,
  );
  await userEvent.click(await screen.findByRole('button', { name: t.apply }));
  await userEvent.type(screen.getByLabelText(t.coverLetter), 'Hi');
  return screen.getByLabelText<HTMLInputElement>(t.cvLabel, { selector: 'input' });
}
const pick = (input: HTMLInputElement, f: File) => userEvent.setup({ applyAccept: false }).upload(input, f);
const send = () => userEvent.click(screen.getByRole('button', { name: t.applySend }));

describe('CV attachment', () => {
  it('refuses a file type that is not allowed and sends nothing', async () => {
    const input = await open();
    await pick(input, file('a.exe'));
    expect(screen.getByRole('alert')).toHaveTextContent(t.cvInvalid);
    expect(screen.queryByText(/^a\./)).not.toBeInTheDocument();
    expect(m.applyToProject).not.toHaveBeenCalled();
  });

  it('refuses a file above 5 MB', async () => {
    const input = await open();
    await pick(input, file('a.pdf', 5 * 1024 * 1024 + 1));
    expect(screen.getByRole('alert')).toHaveTextContent(t.cvTooBig);
    expect(screen.queryByText(/^a\./)).not.toBeInTheDocument();
    expect(m.applyToProject).not.toHaveBeenCalled();
  });

  it('shows the chosen file and sends it', async () => {
    const input = await open();
    const cv = file('Βιογραφικό.PDF', 2048);
    await pick(input, cv);
    expect(screen.getByText('Βιογραφικό.PDF')).toBeInTheDocument();
    expect(screen.getByText(/2 KB/)).toBeInTheDocument();
    await send();
    await waitFor(() => expect(m.applyToProject).toHaveBeenCalledWith(7, 'Hi', cv, expect.any(Function)));
  });

  it('accepts a dropped file', async () => {
    await open();
    const cv = file('cv.docx');
    const zone = screen.getByTestId('cv-dropzone');
    fireEvent.dragEnter(zone, { dataTransfer: { types: ['Files'], files: [] } });
    expect(screen.getByText(t.cvRelease)).toBeInTheDocument();
    fireEvent.drop(zone, { dataTransfer: { types: ['Files'], files: [cv] } });
    expect(await screen.findByText('cv.docx')).toBeInTheDocument();
  });

  it('removes the file and keeps the two-argument request', async () => {
    const input = await open();
    await pick(input, file('cv.png'));
    await userEvent.click(screen.getByRole('button', { name: t.cvRemove }));
    expect(screen.queryByText('cv.png')).not.toBeInTheDocument();
    await send();
    await waitFor(() => expect(m.applyToProject).toHaveBeenCalledWith(7, 'Hi'));
  });

  it('previews the chosen file from the device, uploading nothing', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:cv');
    URL.revokeObjectURL = vi.fn();
    const input = await open();
    await pick(input, file('cv.pdf', 2048));
    await userEvent.click(screen.getByRole('button', { name: el.app.cv.preview }));
    expect(screen.getByRole('dialog', { name: 'cv.pdf' })).toBeInTheDocument();
    expect(await screen.findByTitle(el.app.cv.document('cv.pdf'))).toHaveAttribute('src', 'blob:cv');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('cv.pdf')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: el.app.cv.preview })).toHaveFocus();
    expect(m.applyToProject).not.toHaveBeenCalled();
  });

  it('reports the real upload progress', async () => {
    let finish!: () => void;
    let progress!: (percent: number) => void;
    m.applyToProject.mockImplementation((_id, _text, _cv, onProgress) => {
      progress = onProgress!;
      return new Promise<void>((resolve) => (finish = resolve));
    });
    const input = await open();
    await pick(input, file('cv.pdf'));
    await send();
    act(() => progress(40));
    expect(screen.getByRole('progressbar', { name: t.cvUploading })).toHaveAttribute('aria-valuenow', '40');
    expect(screen.queryByRole('button', { name: t.cvRemove })).not.toBeInTheDocument();
    await act(async () => finish());
  });

  it('explains in Greek that the server found the file too large', async () => {
    m.applyToProject.mockRejectedValue(new ApiError(errorMessage({ status: 413 }), 413, null, null));
    const input = await open();
    await pick(input, file('cv.pdf'));
    await send();
    expect(await screen.findByText(el.errors.byStatus[413])).toBeInTheDocument();
  });

  it('limits the cover letter to what the server accepts', async () => {
    await open();
    expect(screen.getByLabelText(t.coverLetter)).toHaveAttribute('maxlength', '2000');
  });
});
