import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e', workers: 2, timeout: 60_000, expect: { timeout: 8_000 }, reporter: 'list',
  use: { baseURL: 'http://localhost:4173', locale: 'de-CH', trace: 'retain-on-failure' },
  webServer: { command: 'node scripts/e2e-server.mjs', url: 'http://localhost:4173/api/health', timeout: 60_000, gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 } },
});
