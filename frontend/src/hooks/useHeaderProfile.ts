import { useEffect, useState } from 'react';
import { getClientProfile, getMyProfile } from '@/api/app';
import type { Role } from '@/api/appTypes';

const EVENT = 'ergohub:header-profile';

export interface HeaderProfile {
  name: string | null;
  avatarUrl: string | null;
}

const EMPTY: HeaderProfile = { name: null, avatarUrl: null };

/** Tells every mounted header that the signed-in user's name or photo changed, so it updates without a reload. */
export function publishHeaderProfile(profile: HeaderProfile): void {
  window.dispatchEvent(new CustomEvent<HeaderProfile>(EVENT, { detail: profile }));
}

/** The signed-in user's public name and photo. Empty for admins, while loading and when none is set. */
export function useHeaderProfile(role: Role | undefined): HeaderProfile {
  const [profile, setProfile] = useState<HeaderProfile>(EMPTY);
  useEffect(() => {
    if (role !== 'CLIENT' && role !== 'FREELANCER') return;
    let alive = true;
    const load =
      role === 'CLIENT'
        ? getClientProfile().then((p) => ({ name: p.displayName ?? null, avatarUrl: p.avatarUrl }))
        : getMyProfile().then((p) => ({ name: p.displayName || null, avatarUrl: p.avatarUrl }));
    load.then(
      (p) => alive && setProfile(p),
      () => undefined,
    );
    const onChange = (e: Event) => setProfile((e as CustomEvent<HeaderProfile>).detail);
    window.addEventListener(EVENT, onChange);
    return () => {
      alive = false;
      window.removeEventListener(EVENT, onChange);
    };
  }, [role]);
  return profile;
}
