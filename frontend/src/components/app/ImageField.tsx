import { useEffect, useRef, useState } from 'react';
import el from '@/i18n/el';
import { IMAGE_ACCEPT, imageProblem } from '@/lib/media';
import { Button } from '@/components/ui/button';
import { CoverImage } from './CoverImage';

const t = el.app.client;

interface ImageFieldProps {
  /** The image already stored for this listing, if any. */
  current: string | null | undefined;
  /** A file picked but not uploaded yet. */
  file: File | null;
  /** The stored image is marked for removal on save. */
  removed: boolean;
  alt: string;
  disabled?: boolean;
  onPick: (file: File | null) => void;
  onRemoveStored: (removed: boolean) => void;
  onError: (message: string | null) => void;
}

/** Optional cover image control: preview, pick, remove. Nothing is sent until the form is saved. */
export function ImageField({
  current,
  file,
  removed,
  alt,
  disabled,
  onPick,
  onRemoveStored,
  onError,
}: ImageFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const shown = preview ?? (removed ? null : current);
  const hasImage = Boolean(shown);

  const pick = (f: File | undefined) => {
    if (!f) return;
    const problem = imageProblem(f);
    if (input.current) input.current.value = '';
    if (problem) return onError(problem === 'type' ? el.app.image.badType : el.app.image.tooBig);
    onError(null);
    onRemoveStored(false);
    onPick(f);
  };

  const remove = () => {
    onError(null);
    if (file) onPick(null);
    else onRemoveStored(true);
  };

  return (
    <div className="flex flex-col gap-2 md:col-span-2">
      <span id="pr-image-label" className="text-sm font-semibold">
        {t.fImage}
      </span>
      <CoverImage src={shown} alt={alt} className="max-w-sm" />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => input.current?.click()}>
          {hasImage ? t.imageChange : t.imageAdd}
        </Button>
        {hasImage && (
          <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={remove}>
            {t.imageRemove}
          </Button>
        )}
        <input
          ref={input}
          type="file"
          accept={IMAGE_ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          aria-labelledby="pr-image-label"
          disabled={disabled}
          onChange={(e) => pick(e.target.files?.[0])}
        />
      </div>
      <p className="text-xs text-ink-3">{t.imageHint}</p>
    </div>
  );
}
