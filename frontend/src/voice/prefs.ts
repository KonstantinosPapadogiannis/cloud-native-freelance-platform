/**
 * What the browser keeps of voice mode, per user (§7): the consent with the version of its text, the speaker and
 * «Πάντα έλεγχος». It outlives the sign-in, so the key carries a hash and not the name (see lib/forgetUser).
 */

/** Goes up whenever the consent text says something new; everyone is then asked again. */
export const CONSENT_VERSION = 1;

export type VoicePrefs = {
  /** `microphone` is false when the user agreed only to hearing the answers. */
  consent: { version: number; microphone: boolean } | null;
  /** Whether answers are spoken. */
  speaker: boolean;
  /** Every transcript goes to the text box instead of being sent. */
  alwaysReview: boolean;
};

/** FNV-1a. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

const keyOf = (user: string) => `ergohub.voice.${hash(user)}`;

export function readPrefs(user: string): VoicePrefs {
  let saved: Partial<VoicePrefs> | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(keyOf(user)) ?? 'null') as Partial<VoicePrefs> | null;
  } catch {
    // Storage blocked or the entry is broken: the user is asked again.
  }
  const consent = saved?.consent;
  return {
    consent:
      consent?.version === CONSENT_VERSION
        ? { version: CONSENT_VERSION, microphone: consent.microphone === true }
        : null,
    speaker: saved?.speaker !== false,
    alwaysReview: saved?.alwaysReview === true,
  };
}

export function savePrefs(user: string, prefs: VoicePrefs): void {
  try {
    localStorage.setItem(keyOf(user), JSON.stringify(prefs));
  } catch {
    // Storage blocked: the choices last as long as the panel.
  }
}
