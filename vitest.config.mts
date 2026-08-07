import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.spec.ts'],
    setupFiles: ['tests/setup.ts'],
    globals: false,
    env: {
      NODE_ENV: 'test',
      // Several tests deliberately trigger the error paths; their log output
      // would otherwise drown the test report.
      LOG_LEVEL: 'silent',
    },
  },
});
