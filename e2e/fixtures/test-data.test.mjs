import test from 'node:test';
import assert from 'node:assert/strict';

import {
  adminCredentials,
  apiBaseUrl,
  createRunId,
  createTestDataManager,
  uniqueEmail,
} from './test-data.js';

test('createRunId generates unique ids across repeated calls', () => {
  const ids = new Set(Array.from({ length: 100 }, () => createRunId()));
  assert.equal(ids.size, 100);
});

test('createRunId is deterministic for injected clock and random source', () => {
  const id = createRunId({ now: 1700000000000, random: () => 0.5 });
  assert.equal(
    id,
    `${(1700000000000).toString(36)}-${Math.floor(0.5 * 0xffffff)
      .toString(36)
      .padStart(4, '0')}`
  );
});

test('uniqueEmail namespaces the identity and lowercases it', () => {
  assert.equal(uniqueEmail('E2E', 'tenant-1'), 'e2e-tenant-1@example.com');
});

test('adminCredentials defaults to seeded admin and honors env overrides', () => {
  assert.deepEqual(adminCredentials({}), {
    email: 'admin@gmail.com',
    password: '123456',
  });
  assert.deepEqual(
    adminCredentials({
      E2E_ADMIN_EMAIL: 'stage7@example.com',
      E2E_ADMIN_PASSWORD: 'secret',
    }),
    { email: 'stage7@example.com', password: 'secret' }
  );
});

test('apiBaseUrl prefers E2E_API_URL and strips trailing slashes', () => {
  assert.equal(
    apiBaseUrl({ E2E_API_URL: 'https://staging.example.com///' }),
    'https://staging.example.com'
  );
  assert.equal(
    apiBaseUrl({ BASE_URL: 'https://app.example.com/' }),
    'https://app.example.com'
  );
  assert.equal(apiBaseUrl({}), 'http://localhost:3000');
});

test('cleanup runs in reverse order and continues after a failure', async () => {
  const calls = [];
  const manager = createTestDataManager({ runId: 'r1', tenant: { id: 't1' } });

  manager.track({
    id: 'first',
    cleanup: async () => {
      calls.push('first');
      throw new Error('boom');
    },
  });
  manager.track({
    id: 'second',
    cleanup: async () => {
      calls.push('second');
    },
  });
  manager.track({ id: 'no-cleanup' });

  await manager.cleanupAll();

  assert.deepEqual(calls, ['second', 'first']);
  assert.equal(manager.resources.length, 0);
});

test('cleanup is idempotent for repeated calls', async () => {
  let count = 0;
  const manager = createTestDataManager({ runId: 'r2', tenant: { id: 't2' } });
  manager.track({
    cleanup: async () => {
      count += 1;
    },
  });

  await manager.cleanupAll();
  await manager.cleanupAll();
  assert.equal(count, 1);
});
