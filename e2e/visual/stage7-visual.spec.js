import { test, expect } from '@playwright/test';
import { LoginPage } from '../tests/page-objects/LoginPage.js';
import {
  KEY_PAGES,
  FIXED_TIME_ISO,
  MASK_SELECTORS,
  maxDiffPixels,
} from './stage7-visual-plan.mjs';

/**
 * Regresión visual de Stage 7 sobre staging (change
 * `ci-stage7-visual-regression`).
 *
 * Advisory en fase 1 (calibración de `maxDiffPixels`; el job usa
 * `continue-on-error: true` y reporte en el job summary). Baseline PROPIA de
 * staging en `e2e/visual-baseline-staging/`, separada de Stage 4. Entorno
 * único: contenedor pineado `mcr.microsoft.com/playwright:v1.65.1-noble`.
 *
 * Precondición determinista: reloj fijo (`page.clock.setFixedTime`), regiones
 * dinámicas enmascaradas (`mask`) y `animations: 'disabled'`. El seed
 * idempotente (upsert) corre antes en el job.
 */
test.describe('Stage 7 visual regression (staging, advisory phase 1)', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date(FIXED_TIME_ISO));
  });

  for (const target of KEY_PAGES) {
    test(`${target.slug} (${target.path})`, async ({ page }) => {
      if (target.auth) {
        const loginPage = new LoginPage(page);
        await loginPage.goto();
        await loginPage.login(
          process.env.E2E_ADMIN_EMAIL,
          process.env.E2E_ADMIN_PASSWORD
        );
        await page.waitForURL(/.*\/home/);
      }

      await page.goto(target.path);
      await page.waitForLoadState('networkidle');

      const dynamicRegions = MASK_SELECTORS.map((selector) =>
        page.locator(selector)
      );
      await expect(page).toHaveScreenshot(`${target.slug}.png`, {
        fullPage: true,
        animations: 'disabled',
        caret: 'hide',
        mask: dynamicRegions,
        threshold: 0.2,
        maxDiffPixels: maxDiffPixels(),
      });
    });
  }
});
