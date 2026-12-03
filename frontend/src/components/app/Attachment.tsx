import { Download, XIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getAttachment, saveFile } from '@/api/app';
import type { ChatAttachment } from '@/api/appTypes';
import el from '@/i18n/el';
import { thrownMessage } from '@/i18n/errors';
import { fileExtension, sizeLabel } from '@/lib/media';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { FileTile } from './FileTile';

const t = el.app.messenger;

const meta = (file: ChatAttachment) => `${fileExtension(file.name).toUpperCase()} · ${sizeLabel(file.size)}`;

/**
 * The file of a message. Its bytes sit behind the API, so an image is fetched with the token and shown from an object
 * URL, and anything else is only ever saved. Without a `url` the message is still being sent.
 */
export function Attachment({ file, url, mine }: { file: ChatAttachment; url?: string; mine?: boolean }) {
  const image = !!url && file.type.startsWith('image/');
  const [blob, setBlob] = useState<Blob | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!image || !url) return;
    let objectUrl: string | null = null;
    let gone = false;
    setImageFailed(false);
    getAttachment(url).then(
      (data) => {
        if (gone) return;
        objectUrl = URL.createObjectURL(data);
        setBlob(data);
        setSrc(objectUrl);
      },
      () => {
        if (!gone) setImageFailed(true);
      },
    );
    return () => {
      gone = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [image, url, attempt]);

  const download = async () => {
    if (!url) return;
    setError(null);
    try {
      saveFile(blob ?? (await getAttachment(url)), file.name);
    } catch (e) {
      setError(thrownMessage(e));
    }
  };

  const faint = mine ? 'text-on-solid/60' : 'text-ink-3';
  const button = url && (
    <button
      type="button"
      onClick={() => void download()}
      aria-label={t.downloadFile(file.name)}
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-full',
        mine ? 'hover:bg-on-solid/10' : 'hover:bg-ink/10',
      )}
    >
      <Download aria-hidden="true" className="size-4" />
    </button>
  );

  return (
    <div className="min-w-0 whitespace-normal">
      {image ? (
        <>
          {src ? (
            <img src={src} alt={file.name} className="max-h-80 w-full rounded-[18px] object-cover" />
          ) : imageFailed ? (
            <div className="grid h-44 place-content-center justify-items-center gap-2 rounded-[18px] bg-danger-bg">
              <p role="alert" className="text-sm font-medium text-danger">
                {t.imageFailed}
              </p>
              <Button type="button" variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
                {el.states.retry}
              </Button>
            </div>
          ) : (
            <Skeleton className="h-44 w-full rounded-[18px]" />
          )}
          <p className="flex items-center gap-2 pt-1 pl-2.5 text-xs">
            <span className={cn('min-w-0 flex-1 truncate', faint)}>
              {file.name} · {sizeLabel(file.size)}
            </span>
            {button}
          </p>
        </>
      ) : (
        <div className="flex items-center gap-3 py-1.5 pr-1 pl-2.5">
          <FileTile name={file.name} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{file.name}</p>
            <p className={cn('text-xs', faint)}>{url ? meta(file) : t.sending}</p>
          </div>
          {button}
        </div>
      )}
      {error && (
        <p role="alert" className={cn('px-2.5 text-xs font-medium', !mine && 'text-danger')}>
          {error}
        </p>
      )}
    </div>
  );
}

/** The picked file above the message box, with the way to take it back. */
export function AttachmentChip({ file, onRemove }: { file: File; onRemove: () => void }) {
  return (
    <div className="flex max-w-full items-center gap-3 self-start rounded-[18px] bg-surface py-2 pr-2 pl-3.5">
      <FileTile name={file.name} />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{file.name}</p>
        <p className="text-xs text-ink-3">{meta({ name: file.name, type: file.type, size: file.size })}</p>
      </div>
      <button
        type="button"
        onClick={onRemove}
        aria-label={t.removeFile(file.name)}
        className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-ink/10"
      >
        <XIcon aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
