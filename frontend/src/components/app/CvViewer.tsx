import { Download, ExternalLink, FileText, FileWarning, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useEffect, useRef, useState, type DragEvent, type ReactNode, type RefObject } from 'react';
import { saveFile } from '@/api/app';
import el from '@/i18n/el';
import { cvKind, fileExtension, sizeLabel, type CvKind } from '@/lib/media';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { CvDocument } from './CvDocument';
import { CvImage } from './CvImage';
import { FileTile } from './FileTile';
import './cvViewer.css';

const t = el.app.cv;

interface ViewerProps {
  fileName: string;
  /** Reads the bytes: a request for a stored CV, the picked file itself before it is sent. */
  load: () => Promise<Blob>;
}

/** The browser must treat the bytes as what the name says, never as the type a file or a response claims. */
function mimeOf(name: string, kind: CvKind | null): string {
  if (kind === 'pdf') return 'application/pdf';
  if (kind === 'image') return fileExtension(name) === 'png' ? 'image/png' : 'image/jpeg';
  return 'application/octet-stream';
}

/** A file dragged over the window must neither reach the field underneath nor make the browser open it. */
const holdDrag = (e: DragEvent) => {
  e.preventDefault();
  e.stopPropagation();
};
const dragGuard = { onDragEnter: holdDrag, onDragOver: holdDrag, onDragLeave: holdDrag, onDrop: holdDrag };

/** A window over the page that shows one CV. `children` is the button that opens it and gets the focus back. */
export function CvViewer({ children, ...file }: ViewerProps & { children: ReactNode }) {
  const close = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>{children}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay data-ui="v2" data-slot="cv-viewer-overlay" className="cv-viewer-overlay" {...dragGuard} />
        <Dialog.Content
          data-ui="v2"
          data-slot="cv-viewer"
          className="cv-viewer"
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            close.current?.focus();
          }}
          {...dragGuard}
        >
          <Window {...file} closeRef={close} onEscape={() => setOpen(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

type Loaded = { blob: Blob; url: string };

/** Mounted only while the window is on screen, so closing it forgets the file. */
function Window({
  fileName,
  load,
  closeRef,
  onEscape,
}: ViewerProps & { closeRef: RefObject<HTMLButtonElement | null>; onEscape: () => void }) {
  const kind = cvKind(fileName);
  const [attempt, setAttempt] = useState(0);
  const [file, setFile] = useState<Loaded | null>(null);
  const [failure, setFailure] = useState<{ title: string; text: string } | null>(null);
  const [drawn, setDrawn] = useState(false);
  const read = useRef(load);
  read.current = load;

  useEffect(() => {
    let alive = true;
    let url: string | null = null;
    setFile(null);
    setFailure(null);
    setDrawn(false);
    read.current().then(
      (data) => {
        if (!alive) return;
        const blob = new Blob([data], { type: mimeOf(fileName, kind) });
        url = URL.createObjectURL(blob);
        setFile({ blob, url });
      },
      (e: Error) => {
        if (alive) setFailure({ title: t.loadFailed, text: e.message });
      },
    );
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [attempt, fileName, kind]);

  const cannotShow = () => setFailure({ title: t.renderFailed, text: t.renderFailedText });
  // Android browsers have no PDF viewer for a frame; they would show an empty box.
  const noPdf = kind === 'pdf' && navigator.pdfViewerEnabled === false;
  const waiting = !failure && (!file || (kind !== 'pdf' && kind !== null && !drawn));

  return (
    <>
      <header className="flex items-center gap-3 px-4 py-3 sm:gap-4 sm:px-6 sm:py-4">
        <FileTile name={fileName} />
        <div className="min-w-0 flex-1">
          <Dialog.Title
            className="m-0 truncate font-display text-lg leading-tight font-extrabold tracking-[-0.3px]"
            title={fileName}
          >
            {fileName}
          </Dialog.Title>
          <p className="m-0 truncate text-xs text-ink-3">
            {t.label}
            {file && ` · ${sizeLabel(file.blob.size)}`}
          </p>
        </div>
        {kind === 'pdf' && file && !noPdf && (
          <Button asChild variant="ghost" size="icon" className="size-10">
            <a href={file.url} target="_blank" rel="noopener" aria-label={t.openTab} title={t.openTab}>
              <ExternalLink aria-hidden="true" />
            </a>
          </Button>
        )}
        <Button
          type="button"
          variant="brand"
          size="sm"
          className="h-10 max-sm:w-10 max-sm:!px-0"
          disabled={!file}
          onClick={() => file && saveFile(file.blob, fileName)}
        >
          <Download aria-hidden="true" />
          <span className="max-sm:sr-only">{t.download}</span>
        </Button>
        <Dialog.Close asChild>
          <Button
            ref={closeRef}
            type="button"
            variant="ghost"
            size="icon"
            className="size-10"
            aria-label={t.close}
            title={t.close}
          >
            <X aria-hidden="true" className="size-5" />
          </Button>
        </Dialog.Close>
      </header>

      <div className="relative min-h-0 flex-1 bg-bg sm:mx-3 sm:mb-3 sm:overflow-hidden sm:rounded-[20px]">
        {file && !failure && (
          <div className={`absolute inset-0 ${waiting ? 'invisible' : 'cv-reveal'}`}>
            {kind === 'pdf' && !noPdf && <iframe src={file.url} title={t.document(fileName)} className="size-full" />}
            {kind === 'image' && (
              <CvImage url={file.url} alt={t.document(fileName)} onReady={() => setDrawn(true)} onFail={cannotShow} />
            )}
            {kind === 'docx' && (
              <CvDocument
                file={file.blob}
                title={t.document(fileName)}
                onReady={() => setDrawn(true)}
                onFail={cannotShow}
                onEscape={onEscape}
              />
            )}
            {noPdf && (
              <Notice icon={<FileText aria-hidden="true" />} title={t.noPdfTitle} text={t.noPdfText}>
                <Button asChild variant="default" size="sm">
                  <a href={file.url} target="_blank" rel="noopener">
                    {t.openTab}
                  </a>
                </Button>
              </Notice>
            )}
          </div>
        )}
        {/* An image reports itself ready from its own load event, so it stays mounted behind the skeleton. */}
        {waiting && <Loading />}
        {(failure || (file && kind === null)) && (
          <div role="alert" className="cv-reveal absolute inset-0">
            <Notice
              icon={<FileWarning aria-hidden="true" />}
              title={failure?.title ?? t.renderFailed}
              text={failure?.text ?? t.renderFailedText}
            >
              <Button type="button" variant="default" size="sm" onClick={() => setAttempt((n) => n + 1)}>
                {el.states.retry}
              </Button>
            </Notice>
          </div>
        )}
      </div>
    </>
  );
}

/** A page being laid out: the shape of a CV, so the content lands where the eye already is. */
function Loading() {
  const line = 'cv-pulse h-3 rounded-full';
  return (
    <div role="status" className="absolute inset-0 flex justify-center overflow-hidden px-5 pt-5 sm:pt-8">
      <span className="sr-only">{t.loading}</span>
      <div
        aria-hidden="true"
        className="flex h-[130%] w-full max-w-lg flex-col gap-3 rounded-[10px] bg-surface p-7 shadow-float sm:p-10"
      >
        <Skeleton className="cv-pulse mb-1 h-7 w-3/5 rounded-full" />
        <Skeleton className={`${line} w-2/5`} />
        {[0, 1, 2].map((block) => (
          <div key={block} className="mt-6 flex flex-col gap-3">
            <Skeleton className="cv-pulse h-4 w-1/3 rounded-full" />
            <Skeleton className={`${line} w-full`} />
            <Skeleton className={`${line} w-11/12`} />
            <Skeleton className={`${line} w-3/4`} />
          </div>
        ))}
      </div>
    </div>
  );
}

function Notice({
  icon,
  title,
  text,
  children,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <div className="flex size-full flex-col items-center justify-center gap-4 overflow-auto p-6 text-center">
      <span className="grid size-16 -rotate-6 place-items-center rounded-[20px] bg-surface text-ink shadow-float [&_svg]:size-7">
        {icon}
      </span>
      <div className="flex max-w-sm flex-col gap-1.5">
        <p className="m-0 font-display text-xl font-extrabold tracking-[-0.5px]">{title}</p>
        <p className="m-0 text-sm text-ink-2">{text}</p>
      </div>
      {children}
    </div>
  );
}
