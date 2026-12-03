import { useState, type ReactNode } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { MenuIcon } from 'lucide-react';
import el from '@/i18n/el';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/app/ThemeToggle';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { getSession } from '@/lib/session';
import { Footer } from './Footer';
import { Logo } from './Logo';

const links = [
  { to: '/talent', label: el.layout.findTalent },
  { to: '/jobs', label: el.layout.findWork },
  { to: '/how-it-works', label: el.layout.howItWorks },
];

function NavLinks({ className }: { className?: string }) {
  return (
    <>
      {links.map((l) => (
        <Link key={l.to} to={l.to} className={className}>
          {l.label}
        </Link>
      ))}
    </>
  );
}

function AuthButtons() {
  const session = getSession();
  if (session) {
    return (
      <Button className="text-base" asChild>
        <Link to={`/${session.role.toLowerCase()}/dashboard`}>{el.layout.myDashboard}</Link>
      </Button>
    );
  }
  return (
    <>
      <Button variant="outline" className="text-base" asChild>
        <Link to="/login">{el.layout.login}</Link>
      </Button>
      <Button className="text-base" asChild>
        <Link to="/register">{el.layout.signup}</Link>
      </Button>
    </>
  );
}

export function PublicLayout({ children }: { children?: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div data-ui="v2">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-solid focus:px-4 focus:py-2 focus:text-on-solid"
      >
        {el.layout.skipToContent}
      </a>
      <header className="mx-auto flex max-w-[1600px] items-center gap-3 px-4 py-5 lg:gap-6 md:px-16 md:py-[26px]">
        <Logo />
        <nav
          aria-label={el.layout.mainNav}
          className="hidden items-center gap-7 font-medium text-ink-2 lg:ml-3 lg:flex"
        >
          <NavLinks />
        </nav>
        <ThemeToggle className="ml-auto" />
        <div className="hidden items-center gap-3 lg:flex">
          <AuthButtons />
        </div>
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="lg:hidden" aria-label={el.layout.openMenu}>
              <MenuIcon />
            </Button>
          </SheetTrigger>
          <SheetContent>
            <SheetTitle className="sr-only">{el.layout.mainNav}</SheetTitle>
            <div
              className="mt-10 flex flex-col gap-4 px-6 text-lg font-medium"
              onClick={(e) => (e.target as HTMLElement).closest('a') && setMenuOpen(false)}
            >
              <NavLinks />
              <AuthButtons />
            </div>
          </SheetContent>
        </Sheet>
      </header>
      <main id="main" tabIndex={-1} className="outline-none">
        {children ?? <Outlet />}
      </main>
      <Footer />
    </div>
  );
}
