import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import el from '@/i18n/el';
import { PublicLayout } from '@/layouts/PublicLayout';
import { Button } from '@/components/ui/button';
import { PageHead } from '@/components/public/PageHead';
import { useProviders } from '@/lib/useProviders';
import { useIdleLimit } from '@/lib/useSessionPolicy';
import { passkeysSupported } from '@/lib/webauthn';

const t = el.help.signIn;
const names = new Intl.ListFormat('el', { type: 'disjunction' });

function Topic({ title, lines }: { title: string; lines: readonly ReactNode[] }) {
  return (
    <article className="grid content-start gap-4 rounded-[20px] bg-surface p-7 shadow-hairline">
      <h2 className="font-display text-2xl font-extrabold tracking-[-0.5px]">{title}</h2>
      {lines.filter(Boolean).map((line, i) => (
        <p key={i} className="text-ink-2">{line}</p>
      ))}
    </article>
  );
}

export default function SignInHelp() {
  const providers = useProviders();
  const minutes = useIdleLimit();
  useEffect(() => {
    document.title = `${t.title} · ErgoHub`;
  }, []);
  return (
    <PublicLayout>
      <PageHead title={t.title} lead={t.lead} />
      <section className="mx-auto grid max-w-[1600px] gap-5 px-4 pb-10 md:px-16 lg:grid-cols-3">
        <Topic title={t.password.title} lines={t.password.lines} />
        {providers.length > 0 && (
          <Topic
            title={t.providers.title}
            lines={[t.providers.available(names.format(providers.map((p) => p.name))), ...t.providers.lines]}
          />
        )}
        <Topic
          title={t.passkeys.title}
          lines={[!passkeysSupported() && t.passkeys.unsupported, ...t.passkeys.lines]}
        />
        <Topic title={t.idle.title} lines={[minutes !== null && t.idle.limit(minutes), ...t.idle.lines]} />
        <Topic title={t.recovery.title} lines={t.recovery.lines} />
        <Topic title={t.approval.title} lines={t.approval.lines} />
      </section>
      <div className="mx-auto flex max-w-[1600px] flex-wrap gap-3 px-4 pb-16 md:px-16">
        <Button asChild size="lg">
          <Link to="/login">{t.toLogin}</Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link to="/forgot-password">{t.toReset}</Link>
        </Button>
      </div>
    </PublicLayout>
  );
}
