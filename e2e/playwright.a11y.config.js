import { defineConfig } from '@playwright/test';

/**
 * Proyecto Playwright `a11y` — gate WCAG 2.1 AA del Stage 4 (change
 * `ci-a11y-gate`, tasks 1.2/2.1).
 *
 * Sirve el artifact `client-dist` descargado en `apps/client/dist` con
 * `vite preview` (sin rebuild), igual que el patrón de `client-dist` de la
 * convención de wiring del Stage 4. El gate no falla aquí: las violaciones se
 * escriben en `a11y-reports/violations/` y `scripts/ci/a11y-baseline.mjs`
 * aplica el baseline-ratchet (una sola fuente de verdad, testeada).
 */
export default defineConfig({
  testDir: './tests/a11y',
  testMatch: '**/*.spec.js',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  forbidOnly: !!process.env.CI,
  outputDir: 'a11y-reports/test-results',
  reporter: [
    ['list'],
    ['json', { outputFile: 'a11y-reports/playwright.json' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    headless: true,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'a11y',
      use: { browserName: 'chromium' },
    },
  ],
  webServer: {
    // El artifact `client-dist` se descarga en apps/client/dist; preview lo
    // sirve tal cual (SPA fallback incluido), sin compilar de nuevo.
    command:
      'npm --prefix .. run preview --workspace=client-react -- --host 127.0.0.1 --port 5173',
    url: 'http://127.0.0.1:5173/signIn',
    timeout: 60000,
    reuseExistingServer: !process.env.CI,
  },
});
