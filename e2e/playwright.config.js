import { defineConfig } from '@playwright/test';

const REMOTE = process.env.E2E_REMOTE === 'true';
const BASE_URL = process.env.BASE_URL || 'http://localhost:5173';
const REPORT_FILE = process.env.E2E_REPORT_FILE || 'reports/junit-e2e.xml';
const OUTPUT_DIR = process.env.E2E_OUTPUT_DIR || 'reports/test-results';
const RETRIES = process.env.E2E_RETRIES
  ? Number(process.env.E2E_RETRIES)
  : process.env.CI
    ? 2
    : 0;

// Browser policy (change `ci-stage7-e2e-regression`): Chromium always runs.
// Firefox/WebKit only enter when E2E_BROWSERS lists them (evidence-gated:
// analytics above threshold or contractual requirement). WebKit does NOT
// certify branded Safari.
const ALLOWED_BROWSERS = new Set(['chromium', 'firefox', 'webkit']);
const requestedBrowsers = (process.env.E2E_BROWSERS || 'chromium')
  .split(',')
  .map((name) => name.trim().toLowerCase())
  .filter((name) => ALLOWED_BROWSERS.has(name));
const browsers = [...new Set(['chromium', ...requestedBrowsers])];
const projects = browsers.map((name) => ({
  name,
  use: { browserName: name },
}));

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
  retries: RETRIES,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  outputDir: OUTPUT_DIR,
  use: {
    baseURL: BASE_URL,
    headless: true,
    trace: 'on-first-retry',
  },
  projects,
  // Remote staging mode: the deployed app is already running, so local
  // webServers must be disabled. Local mode keeps the dev servers.
  webServer: REMOTE
    ? undefined
    : [
        {
          command: 'npm run dev --workspace=client-react',
          port: 5173,
          timeout: 30000,
          reuseExistingServer: !process.env.CI,
        },
        {
          command: 'npm run dev --workspace=server-express',
          port: 3000,
          timeout: 60000,
          reuseExistingServer: !process.env.CI,
        },
      ],
  reporter: [['list'], ['junit', { outputFile: REPORT_FILE }]],
});
