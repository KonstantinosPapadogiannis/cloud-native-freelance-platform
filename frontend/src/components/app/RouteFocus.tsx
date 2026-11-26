import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

/** On a new page, scrolls to the top and moves focus to the content. Query changes stay where they are. */
export function RouteFocus() {
  const { pathname } = useLocation();
  const previous = useRef(pathname);
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    window.scrollTo(0, 0);
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [pathname]);
  return null;
}
