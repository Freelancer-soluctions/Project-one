import path from 'path';
import { fileURLToPath } from 'url';

import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcPath = path.resolve(__dirname, './src');

// Browser Mode selectivo (change `ci-unit-test-optimization`, D5/task 7):
// SOLO los ficheros `*.browser.test.{js,jsx}` corren en Chromium real; el resto
// de la suite sigue en jsdom con `vitest.config.js`.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': srcPath,
    },
  },
  test: {
    root: __dirname,
    include: ['src/**/*.browser.test.{js,jsx}'],
    setupFiles: ['./tests/setup/setupBrowser.js'],
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      instances: [{ browser: 'chromium' }],
    },
  },
});
