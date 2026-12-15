import { defineConfig, devices } from '@playwright/test';

/** Smoke tests for the static, browser-storage build that GitHub Pages serves under /tater_cooks/. */
const PORT = 4318;
const BASE = '/tater_cooks/';

export default defineConfig({
  testDir: 'tests/e2e-pages',
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${PORT}${BASE}`, trace: 'retain-on-failure' },
  projects: [{ name: 'pages', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 } } }],
  webServer: {
    command: `npm run build:pages && npx vite preview --outDir dist-pages --host 127.0.0.1 --port ${PORT} --strictPort`,
    cwd: 'apps/web',
    url: `http://127.0.0.1:${PORT}${BASE}`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { MISE_BASE: BASE },
  },
});
