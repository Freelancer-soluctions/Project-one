import { defineConfig } from '@playwright/test';

// Production Smoke Tests de Stage 10 (change `cd-stage10-production-smoke`).
// - Suite: subconjunto `@smoke-prod` restringido a lectura (guard estatico en
//   `scripts/ci/stage10-production-smoke.mjs`).
// - Ruta publica real: siempre remoto, sin webServer local.
// - Reintentos 0; trace retain-on-failure; reporter JUnit (evidencia).
// - Timeout total 2-5 min (SMOKE_PROD_TIMEOUT_SECONDS) y fail-fast.
// - Trafico marcado (header X-Smoke-Prod + User-Agent) para excluirlo de
//   KPI/SLO de Stage 11.

const BASE_URL = process.env.BASE_URL || '';
const REPORT_FILE =
  process.env.E2E_REPORT_FILE || 'reports/junit-smoke-prod.xml';
const OUTPUT_DIR =
  process.env.E2E_OUTPUT_DIR || 'reports/test-results-smoke-prod';
const TOTAL_TIMEOUT_SECONDS = Number(
  process.env.SMOKE_PROD_TIMEOUT_SECONDS || 180
);
const USER_AGENT =
  process.env.SMOKE_PROD_USER_AGENT || 'project-one-smoke-prod/1.0';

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
  ],
  grep: /@smoke-prod/,
  retries: 0,
  forbidOnly: true,
  timeout: 60_000,
  globalTimeout: TOTAL_TIMEOUT_SECONDS * 1000,
  maxFailures: 1,
  outputDir: OUTPUT_DIR,
  use: {
    baseURL: BASE_URL,
    headless: true,
    trace: 'retain-on-failure',
    userAgent: USER_AGENT,
    extraHTTPHeaders: {
      'X-Smoke-Prod': 'true',
    },
  },
  // Modo remoto siempre: la ruta publica real ya esta desplegada.
  webServer: undefined,
  reporter: [['list'], ['junit', { outputFile: REPORT_FILE }]],
});
