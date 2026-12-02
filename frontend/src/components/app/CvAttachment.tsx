import { Download, Eye } from 'lucide-react';
import { useState } from 'react';
import { downloadCv, fetchCv } from '@/api/app';
import el from '@/i18n/el';
import { thrownMessage } from '@/i18n/errors';
import { cvFileName } from '@/lib/media';
import { Button } from '@/components/ui/button';
import type { Application } from '@/api/appTypes';
import { CvViewer } from './CvViewer';
import { Feedback, type Message } from './Feedback';
import { FileTile } from './FileTile';

const t = el.app.cv;

/** The CV that came with an application: preview it in the window, or save it. `subject` tells the cards apart. */
export function CvAttachment({
  application,
  subject,
}: {
  application: Application & { cvFilePath: string };
  subject: string;
}) {
  const name = cvFileName(application);
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);

  const download = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await downloadCv(application.id, name);
    } catch (e) {
      setMessage({ tone: 'error', text: thrownMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-auto flex flex-col gap-2">
      <div className="flex items-center gap-2 rounded-[16px] bg-bg p-2 sm:gap-3 sm:py-2.5 sm:pr-2.5 sm:pl-3.5">
        <FileTile name={name} className="h-10 w-8 rounded-[9px] pb-1 text-[9px]" />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{t.label}</span>
        <CvViewer fileName={name} load={() => fetchCv(application.id)}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="max-sm:w-9 max-sm:!px-0"
            aria-label={t.previewFor(subject)}
          >
            <Eye aria-hidden="true" />
            <span className="max-sm:sr-only">{t.preview}</span>
          </Button>
        </CvViewer>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={busy}
          aria-label={t.downloadFor(subject)}
          title={t.download}
          onClick={download}
        >
          <Download aria-hidden="true" />
        </Button>
      </div>
      <Feedback message={message} />
    </div>
  );
}
