import path from 'node:path';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  // Not VITE_-prefixed on purpose: the proxy target must never end up in the bundle.
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.API_PROXY_TARGET || 'http://localhost:8088';
  const assistantTarget = env.ASSISTANT_PROXY_TARGET || 'http://localhost:8090';
  // Build-time switch for voice mode, read through src/voice/flag.ts. Off by default: the voice code is then
  // dead and the bundler drops it, so the bundle has no trace of it.
  const voiceEnabled = env.VITE_VOICE_ENABLED === 'true';

  // The backend's CORS accepts only its own allow-list, so the dev/preview proxy
  // removes the browser's Origin header and Spring treats the call as same-origin.
  const proxy = {
    '/api': {
      target,
      changeOrigin: true,
      ws: true,
      configure: (p: { on: (ev: string, cb: (req: { removeHeader: (n: string) => void }) => void) => void }) => {
        p.on('proxyReq', (req) => req.removeHeader('origin'));
        p.on('proxyReqWs', (req) => req.removeHeader('origin'));
      },
    },
    '/assistant': {
      target: assistantTarget,
      changeOrigin: true,
    },
  };

  return {
    plugins: [react(), tailwindcss()],
    define: { __VOICE_ENABLED__: JSON.stringify(voiceEnabled) },
    resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
    build: { outDir: 'dist' },
    server: { proxy },
    preview: { proxy },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/setupTests.ts'],
      mockReset: true,
      include: ['src/**/*.{test,spec}.{js,jsx,ts,tsx}'],
      testTimeout: 10000,
      coverage: {
        provider: 'v8',
        reporter: ['text', 'lcov', 'html'],
        reportsDirectory: 'coverage',
        include: ['src/**/*.{js,jsx,ts,tsx}'],
        exclude: [
          'src/index.tsx',
          'src/setupTests.ts',
          'src/**/*.test.{js,jsx,ts,tsx}',
          'src/**/__tests__/**',
          'src/**/__mocks__/**',
          'src/vite-env.d.ts',
        ],
      },
    },
  };
});
