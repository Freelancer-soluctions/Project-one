import { defineConfig } from '@playwright/test';

/**
 * Self-check de fixtures de datos aislados (change
 * `ci-stage7-test-data-isolation`). No levanta servidores ni navega: solo
 * verifica que los fixtures Playwright generan identidades únicas y ejecutan
 * el teardown. Lo consume el job `testing-test-data-fixture`.
 */
export default defineConfig({
  testDir: './tests',
  testMatch: 'test-data-fixture.spec.js',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  outputDir: 'reports/test-results-fixtures',
  reporter: [['list']],
  projects: [
    {
      name: 'fixtures',
      use: { browserName: 'chromium' },
    },
  ],
});
