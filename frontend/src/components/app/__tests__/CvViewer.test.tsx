import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/docx', () => ({ DOCX_FRAME: '<body></body>', renderDocx: vi.fn() }));
// The viewer only takes saveFile from the API module; no request is made through it here.
vi.mock('@/api/client', () => ({ api: {} }));

import { renderDocx } from '@/lib/docx';
import el from '@/i18n/el';
import { CvViewer } from '../CvViewer';

const t = el.app.cv;
const draw = vi.mocked(renderDocx);
const made: Blob[] = [];
const revoked = vi.fn();

beforeEach(() => {
  made.length = 0;
  revoked.mockClear();
  URL.createObjectURL = vi.fn((blob) => `blob:cv-${made.push(blob as Blob)}`);
  URL.revokeObjectURL = revoked;
  draw.mockResolvedValue();
  Object.defineProperty(navigator, 'pdfViewerEnabled', { configurable: true, value: true });
});
afterEach(() => vi.restoreAllMocks());

async function open(fileName: string, load = vi.fn(() => Promise.resolve(new Blob(['x'])))) {
  render(
    <CvViewer fileName={fileName} load={load}>
      <button type="button">open</button>
    </CvViewer>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'open' }));
  return load;
}
const frame = () => screen.findByTitle<HTMLIFrameElement>(t.document('cv.pdf'));

describe('CV viewer window', () => {
  it('loads nothing until it is opened', () => {
    const load = vi.fn();
    render(
      <CvViewer fileName="cv.pdf" load={load}>
        <button type="button">open</button>
      </CvViewer>,
    );
    expect(load).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('is a dialog named after the file, with the close button focused', async () => {
    await open('cv.pdf');
    expect(screen.getByRole('dialog', { name: 'cv.pdf' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.close })).toHaveFocus();
  });

  it('closes on Escape and returns focus to the button that opened it', async () => {
    await open('cv.pdf');
    await frame();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'open' })).toHaveFocus();
    expect(revoked).toHaveBeenCalledWith('blob:cv-1');
  });

  it('announces loading until the file arrives', async () => {
    await open(
      'cv.pdf',
      vi.fn(() => new Promise<Blob>(() => {})),
    );
    expect(screen.getByRole('status')).toHaveTextContent(t.loading);
    expect(screen.getByRole('button', { name: t.download })).toBeDisabled();
  });

  it('saves the loaded file under its name without loading it again', async () => {
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
    const load = await open('cv.pdf');
    await frame();
    await userEvent.click(screen.getByRole('button', { name: t.download }));
    expect(saved).toEqual(['cv.pdf']);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('offers a retry when the file does not load', async () => {
    const load = vi
      .fn<() => Promise<Blob>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(new Blob(['x']));
    await open('cv.pdf', load);
    expect(await screen.findByRole('alert')).toHaveTextContent(t.loadFailed);
    expect(screen.getByRole('alert')).toHaveTextContent('offline');
    await userEvent.click(screen.getByRole('button', { name: el.states.retry }));
    expect(await frame()).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('keeps a file dropped on it away from the field underneath', async () => {
    const dropped = vi.fn();
    render(
      <div onDrop={dropped}>
        <CvViewer fileName="cv.pdf" load={() => Promise.resolve(new Blob(['x']))}>
          <button type="button">open</button>
        </CvViewer>
      </div>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(fireEvent.drop(screen.getByRole('dialog'))).toBe(false);
    expect(dropped).not.toHaveBeenCalled();
  });
});

describe('PDF', () => {
  it('hands the browser a PDF, whatever type the file claims', async () => {
    await open(
      'cv.pdf',
      vi.fn(() => Promise.resolve(new Blob(['<script></script>'], { type: 'text/html' }))),
    );
    expect(await frame()).toHaveAttribute('src', 'blob:cv-1');
    expect(made[0].type).toBe('application/pdf');
    expect(screen.getByRole('link', { name: t.openTab })).toHaveAttribute('href', 'blob:cv-1');
  });

  it('offers another way when the browser cannot show PDFs in a page', async () => {
    Object.defineProperty(navigator, 'pdfViewerEnabled', { configurable: true, value: false });
    await open('cv.pdf');
    expect(await screen.findByText(t.noPdfTitle)).toBeInTheDocument();
    expect(screen.queryByTitle(t.document('cv.pdf'))).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.openTab })).toHaveAttribute('target', '_blank');
  });
});

describe('image', () => {
  const image = () => screen.findByRole('img', { name: t.document('cv.png') });
  const level = () => screen.getByTestId('cv-zoom-level').textContent;

  it('zooms with the buttons, within limits, and fits again', async () => {
    await open('cv.png');
    await image();
    expect(made[0].type).toBe('image/png');
    const [out, fit] = [t.zoomOut, t.zoomReset].map((name) => screen.getByRole('button', { name }));
    const into = screen.getByRole('button', { name: t.zoomIn });
    expect(out).toBeDisabled();
    await userEvent.click(into);
    expect(level()).toBe(t.zoomLevel(150));
    for (let i = 0; i < 8; i++) await userEvent.click(into);
    expect(level()).toBe(t.zoomLevel(400));
    expect(into).toBeDisabled();
    await userEvent.click(fit);
    expect(level()).toBe(t.zoomLevel(100));
  });

  it('zooms with the keyboard and with a double click', async () => {
    await open('cv.png');
    const picture = await image();
    await userEvent.keyboard('++');
    expect(level()).toBe(t.zoomLevel(200));
    await userEvent.keyboard('-');
    expect(level()).toBe(t.zoomLevel(150));
    await userEvent.keyboard('0');
    expect(level()).toBe(t.zoomLevel(100));
    await userEvent.dblClick(picture);
    expect(level()).toBe(t.zoomLevel(200));
    await userEvent.dblClick(picture);
    expect(level()).toBe(t.zoomLevel(100));
  });

  it('zooms with two fingers', async () => {
    await open('cv.png');
    const surface = (await image()).closest('[data-cv-canvas]')!;
    const fingers = (gap: number) => {
      const touches = [
        { clientX: 0, clientY: 0 },
        { clientX: gap, clientY: 0 },
      ];
      return { touches, changedTouches: touches }; // the dialog's scroll lock reads the latter
    };
    fireEvent.touchStart(surface, fingers(100));
    fireEvent.touchMove(surface, fingers(250));
    expect(level()).toBe(t.zoomLevel(250));
    fireEvent.touchEnd(surface);
  });

  it('says so when the picture cannot be shown', async () => {
    await open('cv.png');
    fireEvent.error(await image());
    expect(screen.getByRole('alert')).toHaveTextContent(t.renderFailed);
  });
});

describe('DOCX', () => {
  const sheet = () => screen.findByTitle<HTMLIFrameElement>(t.document('cv.docx'));
  // jsdom does not load `srcdoc`, so the test says when the frame is ready.
  const loadSheet = async () => {
    const target = await sheet();
    fireEvent.load(target);
    return target;
  };

  it('draws into a frame that may not run scripts', async () => {
    await open('cv.docx');
    const target = await loadSheet();
    expect(target.getAttribute('sandbox')).toBe('allow-same-origin');
    await waitFor(() => expect(draw).toHaveBeenCalledWith(expect.any(Blob), target.contentDocument, expect.anything()));
    expect(await screen.findByText(t.docxNote)).toBeInTheDocument();
  });

  it('offers a retry when the document cannot be drawn', async () => {
    draw.mockRejectedValueOnce(new Error('broken')).mockResolvedValue();
    await open('cv.docx');
    await loadSheet();
    expect(await screen.findByRole('alert')).toHaveTextContent(t.renderFailed);
    expect(screen.getByRole('button', { name: t.download })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: el.states.retry }));
    await loadSheet();
    await waitFor(() => expect(draw).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });
});
