/// <reference types="vite/client" />

/** Replaced at build time from VITE_VOICE_ENABLED (vite.config.ts). Read it through src/voice/flag.ts. */
declare const __VOICE_ENABLED__: boolean;

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
