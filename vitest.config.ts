import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'shared', include: ['packages/shared/test/**/*.test.ts'], environment: 'node' } },
      { test: { name: 'api', include: ['apps/api/test/**/*.test.ts'], environment: 'node' } },
      { extends: './apps/web/vite.config.ts', test: { name: 'web', include: ['apps/web/src/**/*.test.{ts,tsx}'], environment: 'jsdom', setupFiles: ['./apps/web/src/test/setup.ts'] } },
    ],
  },
});
