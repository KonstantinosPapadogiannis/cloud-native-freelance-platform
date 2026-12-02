import { useState, type ReactNode } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { MenuIcon } from 'lucide-react';
import el from '@/i18n/el';
import { cn } from '@/lib/utils';
import { ThemeToggle } from '@/components/app/ThemeToggle';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Footer } from './Footer';
import { Logo } from './Logo';

export type NavItem = { to: string; label: string; icon?: ReactNode; unread?: number };

function Items({ nav }: { nav: NavItem[] }) {
  return (
    <>
      {nav.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-3 rounded-full px-4 py-3 font-medium',
              isActive ? 'bg-solid text-on-solid' : 'text-ink-2 hover:bg-surface',
            )
          }
        >
          {item.icon}
          {item.label}
          {!!item.unread && (
            <span className="ml-auto flex min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-xs font-bold text-white">
              <span aria-hidden="true">{item.unread}</span>
              <span className="sr-only">{el.app.messenger.unread(item.unread)}</span>
            </span>
          )}
        </NavLink>
      ))}
    </>
  );
}

export function AppLayout({ nav, actions, children }: { nav: NavItem[]; actions?: ReactNode; children?: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const unread = nav.reduce((sum, item) => sum + (item.unread ?? 0), 0);
  return (
    <div data-ui="v2" className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-solid focus:px-4 focus:py-2 focus:text-on-solid"
      >
        {el.layout.skipToContent}
      </a>
      <div className="flex flex-1 flex-col lg:flex-row">
        <aside className="sticky top-0 hidden h-screen w-[264px] shrink-0 flex-col gap-8 p-6 lg:flex">
          <Logo to={nav[0]?.to} />
          <nav aria-label={el.layout.mainNav} className="flex flex-col gap-1">
            <Items nav={nav} />
          </nav>
          <ThemeToggle className="mt-auto" />
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center justify-between px-4 py-4 lg:hidden">
            <Logo to={nav[0]?.to} />
            <div className="flex min-w-0 items-center gap-2">
              {actions}
              <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
                <SheetTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={unread ? el.layout.openMenuUnread(unread) : el.layout.openMenu}
                    className="relative"
                  >
                    <MenuIcon />
                    {unread > 0 && (
                      <span aria-hidden="true" className="absolute right-1 top-1 size-2.5 rounded-full bg-brand" />
                    )}
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="overflow-y-auto pb-4">
                  <SheetTitle className="sr-only">{el.layout.mainNav}</SheetTitle>
                  <nav
                    aria-label={el.layout.mainNav}
                    className="mt-10 flex flex-col gap-1 px-4"
                    onClick={(e) => (e.target as HTMLElement).closest('a') && setMenuOpen(false)}
                  >
                    <Items nav={nav} />
                  </nav>
                  <ThemeToggle className="mx-4 mt-2" />
                </SheetContent>
              </Sheet>
            </div>
          </header>
          <main id="main" tabIndex={-1} className="flex-1 p-4 outline-none lg:p-10">
            {actions && <div className="mb-8 hidden items-center justify-end gap-3 lg:flex">{actions}</div>}
            {children ?? <Outlet />}
          </main>
        </div>
      </div>
      <Footer />
    </div>
  );
}
