import { defineConfig, mergeConfig } from 'vitest/config';
import path from 'path';
import { fileURLToPath } from 'url';
import sharedConfig from '../../config/vitest/vitest.shared.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Quarantine exclusions derived upstream by `scripts/ci/quarantine-exclude.mjs`
 * and passed by `scripts/ci/mutation-sharding.mjs` (or the dry-run gate). A
 * malformed env value fails closed instead of silently dropping exclusions.
 */
function readQuarantineExcludes(): string[] {
  const raw = process.env.MUTATION_QUARANTINE_EXCLUDES;
  if (raw === undefined || raw.trim() === '') return [];
  const parsed: unknown = JSON.parse(raw);
  if (
    !Array.isArray(parsed) ||
    parsed.some((value) => typeof value !== 'string' || value.trim() === '')
  ) {
    throw new Error(
      'MUTATION_QUARANTINE_EXCLUDES must be a JSON array of non-empty strings'
    );
  }
  return parsed;
}

const quarantineExcludes = readQuarantineExcludes();

/**
 * Unit-only Vitest project for Stryker (`stryker.config.mjs`).
 *
 * The main server config also includes `tests/integration/**`, which needs a
 * live PostgreSQL. Mutation testing runs nightly without a database service,
 * so it must evaluate only the unit suite.
 *
 * `globalSetup` is kept because it loads `.env.test` (unit tests assert on
 * required env vars). Its DB seed attempt warns without Postgres but does not
 * fail the unit suite.
 */
export default mergeConfig(
  sharedConfig,
  defineConfig({
    test: {
      root: __dirname,
      environment: 'node',
      globalSetup: ['./tests/setupGlobal.ts'],
      setupFiles: ['./tests/setupTest.ts'],
      include: ['src/**/*.unit.test.{js,ts}', 'tests/**/*.unit.test.{js,ts}'],
      testTimeout: 30000,
      hookTimeout: 15000,
      teardownTimeout: 5000,
      ...(quarantineExcludes.length > 0 ? { exclude: quarantineExcludes } : {}),
      ...(process.env.CI === 'true' ? { maxWorkers: 1, retry: 2 } : {}),
    },
  })
);
