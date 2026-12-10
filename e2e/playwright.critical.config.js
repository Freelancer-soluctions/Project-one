import { defineConfig } from '@playwright/test';

/**
 * Subset E2E de recorridos críticos — Stage 4 (change
 * `ci-e2e-ephemeral-critical`).
 *
 * Corre SOLO specs marcados `@critical` contra el entorno efímero:
 *   - backend = contenedor del `transfer-package` del Stage 3 (sin rebuild),
 *     arrancado por el job;
 *   - frontend = artifact `client-dist`, servido por `serve-static.mjs`.
 *
 * La regresión completa sigue en Stage 7; este config no la duplica.
 * `trace: 'on-first-retry'` deja trazas solo cuando hay un fallo real que
 * merece debugging (evidencia también en runs verdes).
 */
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  testIgnore: [
    '**/node_modules/**',
    '**/apps/**',
    '**/docs/**',
    '**/*.unit.test.js',
    '**/*.integration.test.js',
    '**/*.smoke.test.js',
    '**/*.test.jsx',
    '**/*.test.js',
    '**/a11y/**',
    '**/visual/**',
  ],
  retries: process.env.CI ? 2 : 0,
  forbidOnly: !!process.env.CI,
  timeout: 45_000,
  outputDir: 'reports/test-results-critical',
  reporter: [
    ['list'],
    ['junit', { outputFile: 'reports/junit-e2e-critical.xml' }],
  ],
  use: {
    baseURL: 'http://localhost:5173',
    headless: true,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'critical',
      grep: /@critical/,
      use: { browserName: 'chromium' },
    },
  ],
  webServer: {
    command: 'node ../scripts/ci/serve-static.mjs ../apps/client/dist 5173',
    url: 'http://localhost:5173/signIn',
    timeout: 30000,
    reuseExistingServer: !process.env.CI,
  },
});
