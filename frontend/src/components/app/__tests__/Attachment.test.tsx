import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('axios');

vi.mock('@/api/app', () => ({
  MESSAGE_PAGE_SIZE: 50,
  getAttachment: vi.fn(),
  getReportMessages: vi.fn(),
  saveFile: vi.fn(),
}));

import * as app from '@/api/app';
import el from '@/i18n/el';
import type { Report } from '@/api/appTypes';
import { Attachment } from '../Attachment';
import { ReportChat } from '../ReportChat';

const m = vi.mocked(app);
const t = el.app.messenger;
const pdf = { name: 'Πρόταση.pdf', type: 'application/pdf', size: 842 * 1024 };
const png = { name: 'σχέδιο.png', type: 'image/png', size: 2048 };

describe('Attachment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    URL.createObjectURL = vi.fn(() => 'blob:one');
    URL.revokeObjectURL = vi.fn();
    m.getAttachment.mockResolvedValue(new Blob(['x']));
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows a document by name and size and saves it only on demand', async () => {
    render(<Attachment file={pdf} url="/f/1" />);
    expect(screen.getByText('Πρόταση.pdf')).toBeInTheDocument();
    expect(screen.getByText('PDF · 842 KB')).toBeInTheDocument();
    expect(m.getAttachment).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: t.downloadFile('Πρόταση.pdf') }));
    await waitFor(() => expect(m.saveFile).toHaveBeenCalledWith(expect.any(Blob), 'Πρόταση.pdf'));
    expect(m.getAttachment).toHaveBeenCalledWith('/f/1');
  });

  it('loads an image through the API and releases its object URL', async () => {
    const view = render(<Attachment file={png} url="/f/2" />);
    expect(await screen.findByRole('img', { name: 'σχέδιο.png' })).toHaveAttribute('src', 'blob:one');
    expect(m.getAttachment).toHaveBeenCalledWith('/f/2');
    view.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:one');
  });

  it('offers another try when an image does not load', async () => {
    m.getAttachment.mockRejectedValueOnce(new Error('down'));
    render(<Attachment file={png} url="/f/3" />);
    expect(await screen.findByRole('alert')).toHaveTextContent(t.imageFailed);
    await userEvent.click(screen.getByRole('button', { name: el.states.retry }));
    expect(await screen.findByRole('img', { name: 'σχέδιο.png' })).toBeInTheDocument();
  });

  it('shows a file still being sent without a download', () => {
    render(<Attachment file={pdf} />);
    expect(screen.getByText(t.sending)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('gives the admin the files of a reported conversation', async () => {
    m.getReportMessages.mockResolvedValue({
      total: 1,
      messages: [
        { id: 9, content: '', sender: 'kostas', timestamp: '2026-12-01T10:00:00Z', readAt: null, attachment: pdf },
      ],
    });
    render(<ReportChat report={{ id: 4, conversationFreelancer: 'manolis' } as Report} />);
    await userEvent.click(await screen.findByRole('button', { name: t.downloadFile('Πρόταση.pdf') }));
    expect(m.getAttachment).toHaveBeenCalledWith('/api/report/4/attachments/9');
  });
});
