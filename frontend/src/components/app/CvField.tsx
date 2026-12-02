import { motion } from 'framer-motion';
import { Eye, FileUp } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import el from '@/i18n/el';
import { CV_ACCEPT, cvProblem, sizeLabel } from '@/lib/media';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { Button } from '@/components/ui/button';
import { CvViewer } from './CvViewer';

const t = el.app.freelancer;
const ease = [0.22, 1, 0.36, 1] as const;

interface CvFieldProps {
  id: string;
  file: File | null;
  onChange: (file: File | null) => void;
  /** Percent of the upload already sent, or null when nothing is being sent. */
  progress: number | null;
}

/** Optional CV attachment: drop or browse, then a card of the chosen file. Nothing is sent until the form is. */
export function CvField({ id, file, onChange, progress }: CvFieldProps) {
  const reduced = usePrefersReducedMotion();
  const input = useRef<HTMLInputElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<{ text: string; attempt: number } | null>(null);
  const sending = progress !== null;

  // The button that opened the picker is replaced by the file card (and back), so focus follows it.
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    action.current?.focus({ preventScroll: true });
  }, [file]);

  const pick = (picked: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!picked || sending) return;
    const bad = cvProblem(picked);
    if (bad) {
      const text = bad === 'type' ? t.cvInvalid : t.cvTooBig;
      return setProblem((p) => ({ text, attempt: (p?.attempt ?? 0) + 1 }));
    }
    setProblem(null);
    refocus.current = true;
    onChange(picked);
  };

  const remove = () => {
    setProblem(null);
    refocus.current = true;
    onChange(null);
  };

  const browse = () => input.current?.click();

  const drag = {
    onDragEnter: (e: DragEvent) => {
      e.preventDefault();
      if (!sending) setOver(true);
    },
    onDragOver: (e: DragEvent) => e.preventDefault(),
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      pick(e.dataTransfer.files[0]);
    },
  };

  const enter = (from: Record<string, number>) => (reduced ? false : from);
  const describedBy = problem ? `${id}-hint ${id}-error` : `${id}-hint`;

  return (
    <div role="group" aria-labelledby={`${id}-label`} className="flex flex-col gap-2">
      <span id={`${id}-label`} className="text-sm font-semibold">
        {t.cvLabel}
      </span>
      <motion.div
        key={problem?.attempt ?? 0}
        data-testid="cv-dropzone"
        animate={problem && !reduced ? { x: [0, -9, 8, -5, 3, 0] } : undefined}
        transition={{ duration: 0.45 }}
        {...drag}
      >
        {!file ? (
          <motion.button
            key="empty"
            ref={action}
            type="button"
            onClick={browse}
            aria-describedby={describedBy}
            data-over={over}
            initial={enter({ opacity: 0, y: 8 })}
            animate={{ opacity: 1, y: 0, scale: over && !reduced ? 1.02 : 1 }}
            transition={{ duration: reduced ? 0 : 0.35, ease }}
            className="cv-zone relative flex w-full cursor-pointer flex-col items-center gap-3 rounded-[22px] border-0 bg-bg px-5 py-7 text-center text-ink outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring data-[over=true]:bg-lime data-[over=true]:text-on-lime"
          >
            <svg className="cv-edge" aria-hidden="true">
              <rect />
            </svg>
            <span className="cv-float grid size-14 -rotate-6 place-items-center rounded-[18px] bg-brand text-brand-foreground shadow-lg">
              <FileUp aria-hidden="true" className="size-7" />
            </span>
            {/* Both captions share one cell, so the zone keeps its height under the pointer. */}
            <span className="grid">
              <span className={`col-start-1 row-start-1 flex flex-col gap-1 ${over ? 'invisible' : ''}`}>
                <span className="font-display text-lg font-bold">{t.cvDrop}</span>
                <span className="text-sm font-semibold underline underline-offset-4">{t.cvBrowse}</span>
              </span>
              {over && (
                <span className="col-start-1 row-start-1 self-center font-display text-lg font-bold">
                  {t.cvRelease}
                </span>
              )}
            </span>
          </motion.button>
        ) : (
          <motion.div
            key={`${file.name}-${file.size}-${file.lastModified}`}
            initial={enter({ opacity: 0, y: 14, scale: 0.96 })}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 320, damping: 24 }}
            className="relative overflow-hidden rounded-[22px] bg-bg p-4"
          >
            <div className="flex flex-wrap items-center gap-4">
              <motion.span
                aria-hidden="true"
                initial={enter({ rotate: -28, scale: 0.4 })}
                animate={{ rotate: -6, scale: 1 }}
                transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 14, delay: 0.08 }}
                className="grid h-14 w-12 shrink-0 place-items-end justify-center rounded-[12px] bg-night pb-2 ring-1 ring-inset ring-white/20 font-display text-[11px] font-bold tracking-wide text-lime"
              >
                {file.name.split('.').pop()?.toUpperCase()}
              </motion.span>
              <div className="min-w-0 flex-1 basis-40">
                <p className="m-0 truncate font-semibold" title={file.name}>
                  {file.name}
                </p>
                <p className="m-0 flex items-center gap-2 text-sm text-ink-2">
                  <span>{sizeLabel(file.size)}</span>
                  <span aria-hidden="true">·</span>
                  <span role="status" className="inline-flex items-center gap-1.5">
                    {sending ? (
                      `${progress}%`
                    ) : (
                      <>
                        <svg viewBox="0 0 20 20" aria-hidden="true" className="size-5 shrink-0">
                          <circle cx="10" cy="10" r="10" className="fill-lime" />
                          <path
                            d="M5.5 10.4l3 3 6-6.4"
                            pathLength={1}
                            fill="none"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="cv-check stroke-on-lime"
                          />
                        </svg>
                        {t.cvReady}
                      </>
                    )}
                  </span>
                </p>
              </div>
              {!sending && (
                <div className="flex flex-wrap gap-1">
                  <CvViewer fileName={file.name} load={() => Promise.resolve(file)}>
                    <Button type="button" variant="default" size="sm">
                      <Eye aria-hidden="true" />
                      {el.app.cv.preview}
                    </Button>
                  </CvViewer>
                  <Button ref={action} type="button" variant="outline" size="sm" onClick={browse}>
                    {t.cvChange}
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={remove}>
                    {t.cvRemove}
                  </Button>
                </div>
              )}
            </div>
            {sending && (
              <div
                role="progressbar"
                aria-label={t.cvUploading}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
                className="mt-3 h-2 overflow-hidden rounded-full bg-surface"
              >
                <motion.div
                  className="relative h-full origin-left overflow-hidden rounded-full bg-brand"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: progress / 100 }}
                  transition={{ duration: reduced ? 0 : 0.3, ease }}
                >
                  <span className="cv-sheen absolute inset-y-0 left-0 w-2/5 bg-gradient-to-r from-transparent via-white/60 to-transparent" />
                </motion.div>
              </div>
            )}
          </motion.div>
        )}
      </motion.div>
      <input
        ref={input}
        type="file"
        accept={CV_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        aria-label={t.cvLabel}
        disabled={sending}
        onChange={(e) => pick(e.target.files?.[0])}
      />
      <p id={`${id}-hint`} className="m-0 text-xs text-ink-3">
        {t.cvHint}
      </p>
      {problem && (
        <p id={`${id}-error`} role="alert" className="m-0 text-sm font-medium text-danger">
          {problem.text}
        </p>
      )}
    </div>
  );
}
