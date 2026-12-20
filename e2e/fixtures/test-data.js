import { test as base, expect } from '@playwright/test';

/**
 * Stage 7 test-data fixtures (change `ci-stage7-test-data-isolation`).
 *
 * Every test gets a unique tenant/user identity (runId + random suffix) and a
 * tracked-resource registry. Tracked resources are cleaned up in reverse order
 * after the test, including when the test fails. Cleanup errors are collected
 * and logged so one broken deleter does not skip the rest of the teardown.
 *
 * The project is single-tenant: "tenant" here is the isolated test identity
 * (email/namespace), never shared with UAT manual data.
 */

const DEFAULT_ADMIN = { email: 'admin@gmail.com', password: '123456' };

/**
 * Short random suffix (base36).
 *
 * @param {() => number} random
 * @returns {string}
 */
export function randomSuffix(random = Math.random) {
  return Math.floor(random() * 0xffffff)
    .toString(36)
    .padStart(4, '0');
}

/**
 * Unique run/test id: timestamp in base36 + random suffix.
 *
 * @param {{now?: number, random?: () => number}} [options]
 * @returns {string}
 */
export function createRunId({ now = Date.now(), random = Math.random } = {}) {
  return `${now.toString(36)}-${randomSuffix(random)}`;
}

/**
 * Namespaced unique email for a test identity.
 *
 * @param {string} prefix
 * @param {string} id
 * @returns {string}
 */
export function uniqueEmail(prefix, id) {
  return `${prefix}-${id}@example.com`.toLowerCase();
}

/**
 * Admin credentials for tests. Override with E2E_ADMIN_EMAIL/E2E_ADMIN_PASSWORD
 * in staging; local defaults match `prisma/seed.ts`.
 *
 * @param {Record<string, string | undefined>} [env]
 * @returns {{email: string, password: string}}
 */
export function adminCredentials(env = process.env) {
  return {
    email: env.E2E_ADMIN_EMAIL || DEFAULT_ADMIN.email,
    password: env.E2E_ADMIN_PASSWORD || DEFAULT_ADMIN.password,
  };
}

/**
 * Dedicated read-only identity for Stage 10 Production Smoke Tests
 * (change `cd-stage10-production-smoke`). Never uses the admin or customer
 * account: credentials come from repo secrets SMOKE_PROD_EMAIL /
 * SMOKE_PROD_PASSWORD. Missing credentials fail closed.
 *
 * @param {Record<string, string | undefined>} [env]
 * @returns {{email: string, password: string}}
 */
export function smokeProdCredentials(env = process.env) {
  const email = (env.SMOKE_PROD_EMAIL || '').trim();
  const password = (env.SMOKE_PROD_PASSWORD || '').trim();
  if (!email || !password) {
    throw new Error(
      'SMOKE_PROD_EMAIL/SMOKE_PROD_PASSWORD ausentes: el smoke de produccion exige identidad dedicada de solo lectura (fail-closed)'
    );
  }
  const adminEmail = (env.E2E_ADMIN_EMAIL || '').trim().toLowerCase();
  if (adminEmail && email.toLowerCase() === adminEmail) {
    throw new Error(
      'SMOKE_PROD_EMAIL coincide con E2E_ADMIN_EMAIL: el smoke de produccion nunca usa la cuenta admin/cliente (fail-closed)'
    );
  }
  return { email, password };
}

/**
 * API base URL used by data fixtures. Prefer E2E_API_URL (staging API), then
 * BASE_URL, then the local backend port.
 *
 * @param {Record<string, string | undefined>} [env]
 * @returns {string}
 */
export function apiBaseUrl(env = process.env) {
  return (env.E2E_API_URL || env.BASE_URL || 'http://localhost:3000').replace(
    /\/+$/,
    ''
  );
}

/**
 * Registry of test-created resources with guaranteed teardown.
 *
 * @param {{runId: string, tenant: object, request?: unknown}} params
 */
export function createTestDataManager({ runId, tenant, request }) {
  const resources = [];

  /**
   * Register a resource whose `cleanup()` runs after the test.
   *
   * @template T
   * @param {T & {cleanup?: () => Promise<void> | void}} resource
   * @returns {T}
   */
  const track = (resource) => {
    resources.push(resource);
    return resource;
  };

  const cleanupAll = async () => {
    const errors = [];
    for (const resource of resources.splice(0).reverse()) {
      try {
        if (typeof resource.cleanup === 'function') await resource.cleanup();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length > 0) {
      console.warn(
        `test-data cleanup: ${errors.length} fallo(s)`,
        errors.map((error) =>
          error instanceof Error ? error.message : String(error)
        )
      );
    }
  };

  return { runId, tenant, request, resources, track, cleanupAll };
}

export const test = base.extend({
  runId: [
    // eslint-disable-next-line no-empty-pattern -- Playwright fixture signature
    async ({}, use) => {
      await use(createRunId());
    },
    { scope: 'worker' },
  ],

  // eslint-disable-next-line no-empty-pattern -- Playwright fixture signature
  adminCredentials: async ({}, use) => {
    await use(adminCredentials());
  },

  testTenant: async ({ runId }, use) => {
    const id = `tenant-${runId}-${randomSuffix()}`;
    await use({
      id,
      runId,
      email: uniqueEmail('e2e', id),
      password: 'E2eTest123!',
      name: `E2E Test ${id}`,
    });
  },

  testData: async ({ runId, testTenant, request }, use) => {
    const manager = createTestDataManager({
      runId,
      tenant: testTenant,
      request,
    });
    await use(manager);
    await manager.cleanupAll();
  },
});

export { expect };
