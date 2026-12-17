import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONSENT_VERSION, readPrefs, savePrefs } from './prefs';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const consent = { version: CONSENT_VERSION, microphone: false };

describe('voice preferences', () => {
  it('starts without consent, with the voice of the answers on', () => {
    expect(readPrefs('maria')).toEqual({ consent: null, speaker: true, alwaysReview: false });
  });

  it('keeps them for each user apart', () => {
    savePrefs('maria', { consent, speaker: false, alwaysReview: true });
    expect(readPrefs('maria')).toEqual({ consent, speaker: false, alwaysReview: true });
    expect(readPrefs('nikos').consent).toBeNull();
  });

  it('keeps nothing else, and not the name of the user', () => {
    savePrefs('maria', { consent, speaker: true, alwaysReview: false });
    expect(localStorage.length).toBe(1);
    const key = localStorage.key(0)!;
    expect(key).toMatch(/^ergohub\.voice\./);
    expect(key + localStorage.getItem(key)).not.toContain('maria');
    expect(Object.keys(JSON.parse(localStorage.getItem(key)!)).sort()).toEqual(['alwaysReview', 'consent', 'speaker']);
  });

  it('asks again when the consent text has changed', () => {
    savePrefs('maria', { consent: { version: CONSENT_VERSION - 1, microphone: true }, speaker: false, alwaysReview: false });
    expect(readPrefs('maria')).toEqual({ consent: null, speaker: false, alwaysReview: false });
  });

  it.each(['null', '{', '[]', '{"consent":true,"speaker":"no"}'])('falls back on a broken entry: %s', (entry) => {
    savePrefs('maria', { consent, speaker: true, alwaysReview: false });
    localStorage.setItem(localStorage.key(0)!, entry);
    expect(readPrefs('maria')).toEqual({ consent: null, speaker: true, alwaysReview: false });
  });

  it('works for the open panel when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(() => savePrefs('maria', { consent, speaker: true, alwaysReview: false })).not.toThrow();
    expect(readPrefs('maria').consent).toBeNull();
  });
});
