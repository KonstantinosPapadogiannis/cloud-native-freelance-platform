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
    resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
    build: { outDir: 'dist' },
    server: { proxy },
    preview: { proxy },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/setupTests.js'],
      mockReset: true,
      include: ['src/**/*.{test,spec}.{js,jsx,ts,tsx}'],
      testTimeout: 10000,
      coverage: {
        provider: 'v8',
        reporter: ['text', 'lcov', 'html'],
        reportsDirectory: 'coverage',
        include: ['src/**/*.{js,jsx,ts,tsx}'],
        exclude: [
          'src/index.jsx',
          'src/setupTests.js',
          'src/**/*.test.{js,jsx,ts,tsx}',
          'src/**/__tests__/**',
          'src/**/__mocks__/**',
          'src/vite-env.d.ts',
        ],
      },
    },
  };
});
