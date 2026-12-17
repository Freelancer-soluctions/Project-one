import { test, expect } from '../fixtures/test-data.js';

const cleaned = [];

test.describe('Stage 7 test-data fixtures @fixture', () => {
  test('WHEN fixture creates a tenant THEN identity is unique per test', async ({
    testData,
  }) => {
    expect(testData.tenant.id).toContain(testData.runId);
    expect(testData.tenant.email).toMatch(/^e2e-tenant-.*@example\.com$/);
    testData.track({
      id: testData.tenant.id,
      cleanup: async () => {
        cleaned.push(testData.tenant.id);
      },
    });
  });

  test('WHEN another test runs THEN it receives a different tenant', async ({
    testData,
  }) => {
    expect(testData.tenant.id).toContain(testData.runId);
    testData.track({
      id: testData.tenant.id,
      cleanup: async () => {
        cleaned.push(testData.tenant.id);
      },
    });
  });

  test.afterAll(() => {
    expect(cleaned).toHaveLength(2);
    expect(new Set(cleaned).size).toBe(2);
  });
});
