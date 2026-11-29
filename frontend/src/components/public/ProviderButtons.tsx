import { startUrl, type Provider } from '@/api/oauth';
import { el } from '@/i18n/el';
import { Button } from '@/components/ui/button';
import { ProviderLogo } from './ProviderLogo';

/** Sign-in and sign-up through a provider. Renders nothing when none is configured. */
export function ProviderButtons({ providers }: { providers: Provider[] }) {
  if (!providers.length) return null;
  return (
    <div className="mt-6 grid gap-3">
      <p className="flex items-center gap-3 text-sm text-ink-2 before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
        {el.oauth.or}
      </p>
      {providers.map(({ id, name }) => (
        <Button key={id} asChild variant="outline" size="lg" className="w-full">
          <a href={startUrl(id)}>
            <ProviderLogo id={id} />
            {el.oauth.continueWith(name)}
          </a>
        </Button>
      ))}
    </div>
  );
}
