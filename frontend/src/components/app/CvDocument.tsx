import { useEffect, useRef, useState } from 'react';
import el from '@/i18n/el';
import { DOCX_FRAME, renderDocx } from '@/lib/docx';

const t = el.app.cv;

interface Props {
  file: Blob;
  title: string;
  onReady: () => void;
  onFail: () => void;
  onEscape: () => void;
}

/**
 * A DOCX drawn into a frame that cannot run scripts or load anything remote. The frame is as tall as the
 * document and the window scrolls it; pages wider than the window are scaled down to fit.
 */
export function CvDocument({ file, title, onReady, onFail, onEscape }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const cleanup = useRef<() => void>(() => {});
  const [ready, setReady] = useState(false);
  useEffect(() => () => cleanup.current(), []);

  const draw = async (frame: HTMLIFrameElement) => {
    const doc = frame.contentDocument;
    if (!doc || started.current) return;
    started.current = true;
    try {
      await renderDocx(file, doc, { narrow: (scroller.current?.clientWidth || window.innerWidth) < 640 });
    } catch {
      if (frame.isConnected) onFail();
      return;
    }
    if (!frame.isConnected) return;

    const resize = () => {
      frame.style.height = `${Math.ceil(doc.body.getBoundingClientRect().height)}px`;
    };
    const fit = () => {
      doc.body.style.zoom = '';
      const pages = [...doc.querySelectorAll<HTMLElement>('section.docx')];
      const widest = Math.max(0, ...pages.map((page) => Math.max(page.offsetWidth, page.scrollWidth)));
      if (widest > frame.clientWidth && frame.clientWidth > 0) doc.body.style.zoom = String(frame.clientWidth / widest);
      resize();
    };
    fit();
    // A key pressed while the focus is in the frame never reaches the window around it.
    doc.addEventListener('keydown', (e) => e.key === 'Escape' && onEscape());
    if (typeof ResizeObserver !== 'undefined') {
      // Pictures change the height after the first layout; a rotated phone changes the width.
      const height = new ResizeObserver(resize);
      const width = new ResizeObserver(fit);
      height.observe(doc.body);
      width.observe(frame);
      cleanup.current = () => {
        height.disconnect();
        width.disconnect();
      };
    }
    setReady(true);
    onReady();
  };

  return (
    <div ref={scroller} tabIndex={0} className="size-full overflow-y-auto overflow-x-hidden overscroll-contain">
      <div className="px-3 pt-3 pb-4 sm:px-6 sm:pt-6">
        <iframe
          title={title}
          sandbox="allow-same-origin"
          srcDoc={DOCX_FRAME}
          onLoad={(e) => void draw(e.currentTarget)}
          className="block w-full"
        />
      </div>
      {ready && <p className="m-0 px-6 pb-5 text-center text-xs text-ink-3">{t.docxNote}</p>}
    </div>
  );
}
