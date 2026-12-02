import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { PublicLayout } from '@/layouts/PublicLayout';
import { AppLayout } from '@/layouts/AppLayout';

const tokens = [
  'bg',
  'surface',
  'ink',
  'ink-2',
  'ink-3',
  'accent',
  'lime',
  'night',
  'night-2',
  'night-ink',
  'night-ink-2',
];
const variants = ['default', 'brand', 'outline', 'ghost', 'link', 'destructive'] as const;
const sizes = ['sm', 'default', 'lg'] as const;

// Developer-only page: texts are intentionally not in el.ts.
export default function UiPreview() {
  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-[1440px] flex-col gap-12 px-4 py-10 md:px-10">
        <section className="flex flex-col gap-4">
          <h1 className="font-display text-[clamp(40px,7vw,96px)] font-extrabold leading-[0.95] tracking-[-2px]">
            Βρες τη δουλειά που{' '}
            <em className="inline-block rotate-[-2deg] rounded-lg bg-brand px-3 not-italic">σου ταιριάζει</em>
          </h1>
          <p className="max-w-xl text-ink-2">
            Δοκιμαστική σελίδα για developers: χρώματα, γραμματοσειρές και components του v2. Ελληνικά glyphs: Δουλειά,
            Ελληνικά.
          </p>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display text-2xl font-extrabold">Tokens</h2>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {tokens.map((t) => (
              <div key={t} className="flex flex-col gap-2">
                <div className="h-16 rounded-sm shadow-hairline" style={{ background: `var(--${t})` }} />
                <code className="text-sm text-ink-2">--{t}</code>
              </div>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display text-2xl font-extrabold">Buttons</h2>
          {sizes.map((s) => (
            <div key={s} className="flex flex-wrap items-center gap-3">
              {variants.map((v) => (
                <Button key={v} variant={v} size={s}>
                  {v}
                </Button>
              ))}
            </div>
          ))}
        </section>

        <section className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Φόρμα</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="preview-name">Όνομα χρήστη</Label>
                <Input id="preview-name" placeholder="maria" />
              </div>
              <div className="flex gap-2">
                <Badge>Νέο</Badge>
                <Badge variant="secondary">Σε εξέλιξη</Badge>
                <Badge variant="outline">Ολοκληρώθηκε</Badge>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Φόρτωση</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-6 w-full" />
              <Skeleton className="h-24 w-full" />
            </CardContent>
          </Card>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display text-2xl font-extrabold">AppLayout</h2>
          <div className="relative isolate h-80 overflow-hidden rounded-md [transform:translateZ(0)]">
            <AppLayout
              nav={[
                { to: '/dev/ui', label: 'Επισκόπηση' },
                { to: '/dev/ui#b', label: 'Δεύτερο' },
              ]}
            >
              <p>Ουδέτερο περιεχόμενο.</p>
            </AppLayout>
          </div>
        </section>
      </div>
    </PublicLayout>
  );
}
