import { test, expect } from '@playwright/test';
import { LoginPage, DashboardPage } from './page-objects/LoginPage';
import { smokeProdCredentials } from '../fixtures/test-data.js';

// Production Smoke Tests de Stage 10 (change `cd-stage10-production-smoke`).
// Solo lectura: guard estatico anti-escritura sobre los specs `@smoke-prod`.
// Identidad dedicada de solo lectura via SMOKE_PROD_EMAIL/SMOKE_PROD_PASSWORD.

const READ_ONLY = (() => {
  try {
    return smokeProdCredentials();
  } catch {
    return null;
  }
})();

const describeFn = READ_ONLY ? test.describe : test.describe.skip;
describeFn('Production Smoke (read-only)', () => {
  test('public sign-in route loads @smoke-prod @critical', async ({ page }) => {
    test.setTimeout(45000);
    const loginPage = new LoginPage(page);
    await loginPage.goto();
    await expect(page).toHaveURL(/.*signIn/);
    await expect(loginPage.emailInput).toBeVisible();
    await expect(loginPage.passwordInput).toBeVisible();
  });

  test('read-only identity reaches dashboard and sees navigation @smoke-prod @critical', async ({
    page,
  }) => {
    test.setTimeout(45000);
    const loginPage = new LoginPage(page);
    const dashboardPage = new DashboardPage(page);
    await loginPage.goto();
    await loginPage.login(READ_ONLY.email, READ_ONLY.password);
    await expect(page).toHaveURL(/.*home/);
    await expect(dashboardPage.isUserLoggedIn()).resolves.toBeTruthy();
    await expect(dashboardPage.sidebar).toBeVisible();
  });

  test('orders list view loads from the public route @smoke-prod', async ({
    page,
  }) => {
    test.setTimeout(45000);
    const loginPage = new LoginPage(page);
    await loginPage.goto();
    await loginPage.login(READ_ONLY.email, READ_ONLY.password);
    await expect(page).toHaveURL(/.*home/);
    await page.goto('/home/clientOrder');
    await expect(page).toHaveURL(/.*clientOrder/);
    await expect(page.locator('#clientOrder-filters-form')).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator('table')).toBeVisible();
  });
});
