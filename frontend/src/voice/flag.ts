/**
 * Build-time voice switch (VITE_VOICE_ENABLED, see vite.config.ts). `__VOICE_ENABLED__` is a literal after the
 * build, so every `if (VOICE_ENABLED)` branch is dropped when voice is off. The lazy import sits here, behind the
 * literal itself, because the bundler plans chunks before it folds constants across modules: written in
 * AssistantPanel it would still emit an empty voice chunk.
 * Tests flip both with vi.mock('@/voice/flag').
 */
export const VOICE_ENABLED: boolean = __VOICE_ENABLED__;

export const loadVoiceLayer = __VOICE_ENABLED__ ? () => import('./VoiceLayer') : null;
