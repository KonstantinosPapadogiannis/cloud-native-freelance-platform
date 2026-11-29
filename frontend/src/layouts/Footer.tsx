import { Link } from 'react-router-dom';
import el from '@/i18n/el';
import { getSession } from '@/lib/session';
import { Logo } from './Logo';
import visa from '@/assets/payments/visa.svg';
import mastercard from '@/assets/payments/mastercard.svg';
import amex from '@/assets/payments/americanexpress.svg';
import paypal from '@/assets/payments/paypal.svg';
import applepay from '@/assets/payments/applepay.svg';
import googlepay from '@/assets/payments/googlepay.svg';

const t = el.footer;
const REPO = 'https://github.com/KonstantinosPapadogiannis/cloud-native-freelance-platform';

const payments = [
  { src: visa, name: t.pay.visa },
  { src: mastercard, name: t.pay.mastercard },
  { src: amex, name: t.pay.amex },
  { src: paypal, name: t.pay.paypal },
  { src: applepay, name: t.pay.applepay },
  { src: googlepay, name: t.pay.googlepay },
];

const baseColumns = [
  {
    title: t.platform,
    links: [
      { to: '/talent', label: el.layout.findTalent },
      { to: '/jobs', label: el.layout.findWork },
      { to: '/how-it-works', label: el.layout.howItWorks },
      { to: '/policies', label: t.policies },
    ],
  },
  {
    title: t.account,
    links: [
      { to: '/login', label: el.layout.login },
      { to: '/register', label: el.layout.signup },
    ],
  },
];

/** Single footer shared by the public pages, the auth pages and all three dashboards. */
export function Footer() {
  // Signed-in users already have their dashboard link; login/signup would be misleading.
  const columns = getSession() ? baseColumns.slice(0, 1) : baseColumns;
  return (
    <footer aria-label={t.label} className="mt-16 bg-night text-night-ink">
      <div className="mx-auto grid max-w-[1600px] gap-10 px-4 py-12 md:px-16 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="flex flex-col gap-4">
          <span className="inline-block rounded-2xl bg-white px-4 py-2 self-start">
            {/* The plate is white in both themes. */}
            <Logo className="text-night" />
          </span>
          <p className="max-w-sm text-night-ink-2">{t.about}</p>
        </div>
        {columns.map((c) => (
          <nav key={c.title} aria-label={c.title} className="flex flex-col gap-3">
            <h2 className="font-display text-lg font-extrabold text-white">{c.title}</h2>
            {c.links.map((l) => (
              <Link key={l.to} to={l.to} className="w-fit hover:text-white hover:underline">
                {l.label}
              </Link>
            ))}
          </nav>
        ))}
        <nav aria-label={t.project} className="flex flex-col gap-3">
          <h2 className="font-display text-lg font-extrabold text-white">{t.project}</h2>
          <a href={REPO} target="_blank" rel="noopener noreferrer" className="w-fit hover:text-white hover:underline">
            {t.source}
          </a>
        </nav>
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-[1600px] flex-col gap-5 px-4 py-6 md:px-16 lg:flex-row lg:items-center lg:justify-between">
          <p className="text-sm text-night-ink-2">{t.copyright(new Date().getFullYear())}</p>
          <ul aria-label={t.payments} className="m-0 flex list-none flex-wrap gap-2 p-0">
            {payments.map((p) => (
              <li key={p.name} className="flex h-12 w-[88px] items-center justify-center rounded-xl bg-white px-3">
                <img src={p.src} alt={p.name} className="h-8 w-full object-contain" />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}
