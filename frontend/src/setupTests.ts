// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

// CRA applied src/__mocks__/react-router-dom automatically; Vitest does not.
vi.mock('react-router-dom', () => import('./__mocks__/react-router-dom.jsx'));

// Global mock for axios to prevent ES modules issues
vi.mock('axios', () => {
  const axiosMock = {
    create: vi.fn(() => ({
      interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } },
      get: vi.fn(() => Promise.resolve({ data: {} })),
      post: vi.fn(() => Promise.resolve({ data: {} })),
      put: vi.fn(() => Promise.resolve({ data: {} })),
      delete: vi.fn(() => Promise.resolve({ data: {} })),
      defaults: {
        headers: {
          common: {},
        },
      },
    })),
    get: vi.fn(() => Promise.resolve({ data: {} })),
    post: vi.fn(() => Promise.resolve({ data: {} })),
    put: vi.fn(() => Promise.resolve({ data: {} })),
    delete: vi.fn(() => Promise.resolve({ data: {} })),
  };
  return { ...axiosMock, default: axiosMock };
});

// Mock jwt-decode to prevent ES modules issues
vi.mock('jwt-decode', () => ({
  jwtDecode: vi.fn(() => ({ sub: 'test', exp: Date.now() / 1000 + 3600 })),
}));

// localStorage and sessionStorage stay the real jsdom ones. The Jest setup assigned
// mocks to `global.localStorage`, which jsdom silently ignores (getter only), so
// tests that need a mock install their own with Object.defineProperty.

// Mock window.matchMedia. The implementation is passed to vi.fn() because
// `mockReset` restores that one, but drops anything set by mockImplementation().
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(), // deprecated
    removeListener: vi.fn(), // deprecated
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// Mock IntersectionObserver
global.IntersectionObserver = class IntersectionObserver {
  readonly root = null;
  readonly rootMargin = '';
  readonly thresholds = [];
  takeRecords() {
    return [];
  }
  observe() {
    return null;
  }
  disconnect() {
    return null;
  }
  unobserve() {
    return null;
  }
};

// Mock framer-motion to prevent animation issues in tests
vi.mock('framer-motion', () => ({
  motion: {
    div: 'div',
    button: 'button',
    span: 'span',
    h1: 'h1',
    h2: 'h2',
    h3: 'h3',
    p: 'p',
    section: 'section',
    article: 'article',
    aside: 'aside',
  },
  AnimatePresence: ({ children }: { children?: unknown }) => children,
  MotionConfig: ({ children }: { children?: unknown }) => children,
}));

// Suppress console warnings during tests
const originalError = console.error;
beforeAll(() => {
  console.error = (...args) => {
    if (
      typeof args[0] === 'string' &&
      (args[0].includes('Warning: ReactDOM.render is no longer supported') ||
        args[0].includes('React does not recognize the `whileHover` prop') ||
        args[0].includes('React does not recognize the `whileTap` prop'))
    ) {
      return;
    }
    originalError.call(console, ...args);
  };
});

afterAll(() => {
  console.error = originalError;
});
