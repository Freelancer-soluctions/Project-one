import { test, expect } from '@playwright/test';

/**
 * Visual regression — frontend construido (`client-dist`), Stage 4 (change
 * `ci-visual-regression`).
 *
 * Solo páginas deterministas: sin datos de BD, sin sesión y sin red externa.
 * Cualquier dato dinámico haría que la baseline cambiara por motivos ajenos a
 * la UI. Las páginas autenticadas quedan fuera hasta que exista una fixture de
 * datos determinista compartida (misma dependencia que el gate de a11y).
 */
const PAGES = [
  { name: 'signIn', path: '/signIn' },
  { name: 'signUp', path: '/signUp' },
];

test.describe('Visual regression — WCAG-agnostic UI snapshots', () => {
  for (const target of PAGES) {
    test(`${target.name} (${target.path})`, async ({ page }) => {
      await page.goto(target.path);
      await page.waitForLoadState('networkidle');

      // `threshold` + `maxDiffPixelRatio` documentados en
      // `playwright.visual.config.js` (D4); el retry de CI absorbe el
      // anti-aliasing residual dentro del mismo entorno pineado.
      await expect(page).toHaveScreenshot(`${target.name}.png`, {
        fullPage: true,
        animations: 'disabled',
        caret: 'hide',
        threshold: 0.2,
        maxDiffPixelRatio: 0.02,
      });
    });
  }
});
