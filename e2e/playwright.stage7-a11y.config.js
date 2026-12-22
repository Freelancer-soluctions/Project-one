import { defineConfig } from '@playwright/test';

/**
 * Auditoría de accesibilidad de Stage 7 (change `ci-stage7-a11y-audit`).
 *
 * Corre SOLO contra staging desplegado (`BASE_URL`/`STAGING_URL`); no levanta
 * webServer local. A diferencia del proyecto `a11y` de Stage 4, no sirve el
 * artifact `client-dist`: usa datos reales y todos los roles.
 */
const BASE_URL = process.env.BASE_URL || process.env.STAGING_URL || '';

export default defineConfig({
  testDir: './a11y',
  testMatch: '**/*.spec.js',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  outputDir: 'a11y-reports/stage7/test-results',
  reporter: [
    ['list'],
    ['json', { outputFile: 'a11y-reports/stage7/playwright.json' }],
    ['junit', { outputFile: 'a11y-reports/stage7/junit-a11y-audit.xml' }],
  ],
  use: {
    baseURL: BASE_URL || 'http://127.0.0.1:5173',
    headless: true,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'a11y-stage7',
      use: { browserName: 'chromium' },
    },
  ],
});
