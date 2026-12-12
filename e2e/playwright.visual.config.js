import { defineConfig } from '@playwright/test';

/**
 * Proyecto Playwright de visual regression — Stage 4 (change
 * `ci-visual-regression`).
 *
 * ENTORNO FIJO (D2): la baseline se genera y se compara dentro del mismo
 * contenedor pineado (`mcr.microsoft.com/playwright:v<versión>-noble`) sobre
 * `ubuntu-24.04`. No ejecutar `--update-snapshots` fuera de ese entorno.
 *
 * THRESHOLD (D4): `threshold: 0.2` (tolerancia por canal de color, default de
 * Playwright) + `maxDiffPixelRatio: 0.02` (≤2% de píxeles distintos) absorben
 * anti-aliasing residual. La tasa de falsos positivos objetivo es <2% medida
 * en ≥5 corridas; 1 retry en CI evita un rojo por un diff esporádico.
 *
 * La baseline vive en `tests/visual/visual.spec.js-snapshots/` con sufijo `-linux`
 * (Playwright añade `{-snapshotSuffix}` automáticamente; solo existe la variante
 * Linux del contenedor pineado `mcr.microsoft.com/playwright:v1.65.1-noble`).
 */
export default defineConfig({
  testDir: './tests/visual',
  testMatch: '**/*.spec.js',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: !!process.env.CI,
  outputDir: 'visual-reports/test-results',
  snapshotPathTemplate:
    '{testDir}/{testFilePath}-snapshots/{arg}{-snapshotSuffix}{ext}',
  reporter: [
    ['list'],
    ['junit', { outputFile: 'visual-reports/junit-visual.xml' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:5173',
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
  webServer: {
    command: 'node ../scripts/ci/serve-static.mjs ../apps/client/dist 5173',
    url: 'http://127.0.0.1:5173/signIn',
    timeout: 30000,
    reuseExistingServer: !process.env.CI,
  },
});
