import el from '@/i18n/el';
import { isGreekName, vocative } from '@/lib/greekName';
import { getSession } from '@/lib/session';
import { useHeaderProfile } from './useHeaderProfile';

/** The dashboard heading, addressing the user by name when the name is Greek. */
export function useGreeting(): string {
  const session = getSession();
  const { name } = useHeaderProfile(session?.role);
  const full = name ?? session?.username ?? '';
  return isGreekName(full) ? el.app.greetingNamed(vocative(full.trim())) : el.app.greeting;
}
