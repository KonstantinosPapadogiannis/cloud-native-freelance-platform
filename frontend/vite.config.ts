import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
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
      include: ['src/**/*.{js,jsx}'],
      exclude: [
        'src/index.js',
        'src/reportWebVitals.js',
        'src/setupTests.js',
        'src/**/*.test.{js,jsx}',
        'src/**/__tests__/**',
        'src/**/__mocks__/**',
      ],
    },
  },
});
