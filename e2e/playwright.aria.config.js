import { defineConfig } from '@playwright/test';

/**
 * ARIA snapshots de accesibilidad (change `ci-snapshot-test-optimization`).
 *
 * Usa `toMatchAriaSnapshot()` sobre el accessibility tree (YAML determinista,
 * sin pixels) de componentes críticos públicos (signIn/signUp). Sirve el
 * artifact `client-dist` con `vite preview` sin rebuild, igual que el gate a11y.
 *
 * Modo advisory inicialmente: el job `aria-snapshots` de ci.yml usa
 * `continue-on-error: true` hasta calibrar (task 4.4).
 */
export default defineConfig({
  testDir: './tests/aria',
  testMatch: '**/*.spec.js',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  forbidOnly: !!process.env.CI,
  outputDir: 'aria-reports/test-results',
  reporter: [
    ['list'],
    ['junit', { outputFile: 'aria-reports/junit-aria.xml' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    headless: true,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'aria',
      use: { browserName: 'chromium' },
    },
  ],
  webServer: {
    command:
      'npm --prefix .. run preview --workspace=client-react -- --host 127.0.0.1 --port 5173',
    url: 'http://127.0.0.1:5173/signIn',
    timeout: 60000,
    reuseExistingServer: !process.env.CI,
  },
});
