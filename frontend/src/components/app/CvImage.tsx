import { Maximize, Minus, Plus } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type TouchEvent } from 'react';
import el from '@/i18n/el';
import { Button } from '@/components/ui/button';

const t = el.app.cv;
const MIN = 1;
const MAX = 4;
const STEP = 0.5;
const clamp = (zoom: number) => Math.min(MAX, Math.max(MIN, Math.round(zoom * 100) / 100));
const spread = ({ touches }: TouchEvent) =>
  Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);

interface Props {
  url: string;
  alt: string;
  onReady: () => void;
  onFail: () => void;
}

/** A picture fitted to the window that can be enlarged with buttons, keys, a double click or two fingers. */
export function CvImage({ url, alt, onReady, onFail }: Props) {
  const [zoom, setZoom] = useState(MIN);
  const canvas = useRef<HTMLDivElement>(null);
  const shown = useRef(MIN);
  const pinch = useRef<{ gap: number; zoom: number } | null>(null);
  const grab = useRef<{ x: number; y: number } | null>(null);
  const by = (step: number) => setZoom((z) => clamp(z + step));

  // Whatever was in the middle of the window stays there.
  useLayoutEffect(() => {
    const box = canvas.current!;
    const ratio = zoom / shown.current;
    shown.current = zoom;
    box.scrollLeft = (box.scrollLeft + box.clientWidth / 2) * ratio - box.clientWidth / 2;
    box.scrollTop = (box.scrollTop + box.clientHeight / 2) * ratio - box.clientHeight / 2;
  }, [zoom]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return; // the browser's own zoom
      if (e.key === '+' || e.key === '=') by(STEP);
      else if (e.key === '-') by(-STEP);
      else if (e.key === '0') setZoom(MIN);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // A mouse drags the enlarged picture; fingers already scroll it natively.
  const drag = {
    onPointerDown: (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || zoom === MIN) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      grab.current = { x: e.clientX, y: e.clientY };
    },
    onPointerMove: (e: PointerEvent) => {
      if (!grab.current) return;
      canvas.current!.scrollBy(grab.current.x - e.clientX, grab.current.y - e.clientY);
      grab.current = { x: e.clientX, y: e.clientY };
    },
    onPointerUp: () => {
      grab.current = null;
    },
  };

  return (
    <>
      <div
        ref={canvas}
        data-cv-canvas
        tabIndex={0}
        className={`size-full touch-pan-x touch-pan-y overflow-auto overscroll-contain ${zoom > MIN ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'}`}
        onDoubleClick={() => setZoom((z) => (z > MIN ? MIN : 2))}
        onTouchStart={(e) => {
          if (e.touches.length === 2) pinch.current = { gap: spread(e), zoom };
        }}
        onTouchMove={(e) => {
          const from = pinch.current;
          if (from && e.touches.length === 2) setZoom(clamp((from.zoom * spread(e)) / from.gap));
        }}
        onTouchEnd={() => {
          pinch.current = null;
        }}
        {...drag}
      >
        <div className="p-4 pb-20 sm:p-6 sm:pb-20" style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}>
          <img
            src={url}
            alt={alt}
            draggable={false}
            onLoad={onReady}
            onError={onFail}
            className="block size-full object-contain drop-shadow-xl select-none"
          />
        </div>
      </div>
      <div
        role="group"
        aria-label={t.zoom}
        className="on-night absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-night p-1.5 text-white shadow-float ring-1 ring-white/15"
      >
        <ZoomButton label={t.zoomOut} disabled={zoom <= MIN} onClick={() => by(-STEP)}>
          <Minus aria-hidden="true" />
        </ZoomButton>
        <span
          data-testid="cv-zoom-level"
          aria-live="polite"
          className="w-14 text-center text-sm font-semibold tabular-nums"
        >
          {t.zoomLevel(Math.round(zoom * 100))}
        </span>
        <ZoomButton label={t.zoomIn} disabled={zoom >= MAX} onClick={() => by(STEP)}>
          <Plus aria-hidden="true" />
        </ZoomButton>
        <ZoomButton label={t.zoomReset} onClick={() => setZoom(MIN)}>
          <Maximize aria-hidden="true" />
        </ZoomButton>
      </div>
    </>
  );
}

function ZoomButton({ label, ...props }: { label: string } & React.ComponentProps<'button'>) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      className="size-10 !text-white hover:bg-night-2 hover:!text-lime"
      {...props}
    />
  );
}
