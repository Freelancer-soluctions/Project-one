import { defineConfig } from '@playwright/test';

/**
 * Regresión visual de Stage 7 (change `ci-stage7-visual-regression`).
 *
 * Corre SOLO contra staging desplegado (`BASE_URL`/`STAGING_URL`); no levanta
 * `webServer` local. Renderer único: contenedor pineado
 * `mcr.microsoft.com/playwright:v1.65.1-noble` sobre `ubuntu-24.04`.
 *
 * Baseline PROPIA de staging en `e2e/visual-baseline-staging/` (separada de
 * la baseline de Stage 4 en `e2e/tests/visual/visual.spec.js-snapshots/`).
 * Ventana de captura 1280×720, `deviceScaleFactor: 1`.
 */
const BASE_URL = process.env.BASE_URL || process.env.STAGING_URL || '';

export default defineConfig({
  testDir: './visual',
  testMatch: '**/*.spec.js',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  outputDir: 'visual-reports/stage7/test-results',
  snapshotPathTemplate:
    '{testDir}/../visual-baseline-staging/{arg}{-snapshotSuffix}{ext}',
  reporter: [
    ['list'],
    ['junit', { outputFile: 'visual-reports/stage7/junit-visual-staging.xml' }],
  ],
  use: {
    baseURL: BASE_URL || 'https://staging.invalid',
    headless: true,
    deviceScaleFactor: 1,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        viewport: { width: 1280, height: 720 },
      },
    },
  ],
});
