import { test, expect } from '@playwright/test';

/**
 * ARIA snapshots — accessibility tree de componentes críticos (change
 * `ci-snapshot-test-optimization`).
 *
 * Solo páginas públicas deterministas (sin sesión ni red externa). El snapshot
 * es el accessibility tree YAML de `toMatchAriaSnapshot()`: un cambio de roles,
 * labels o estructura del formulario falla con el diff.
 */
const TARGETS = [
  { slug: 'signIn', path: '/signIn' },
  { slug: 'signUp', path: '/signUp' },
];

test.describe('ARIA snapshots — accessibility tree', () => {
  for (const target of TARGETS) {
    test(`${target.slug} form accessibility tree`, async ({ page }) => {
      await page.goto(target.path);
      await page.waitForLoadState('networkidle');

      const form = page.locator('form').first();
      await expect(form).toBeVisible();
      await expect(form).toMatchAriaSnapshot();
    });
  }
});
