import { defineConfig } from 'vitest/config';

// Unit tests run in plain Node (with fake-indexeddb) unless a test file asks for jsdom
// with a first-line comment:  // @vitest-environment jsdom
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    environment: 'node',
    setupFiles: ['src/test/setup.ts'],
    restoreMocks: true,
  },
  define: { __APP_VERSION__: JSON.stringify('test'), __BUILD_TIME__: JSON.stringify('test') },
});
