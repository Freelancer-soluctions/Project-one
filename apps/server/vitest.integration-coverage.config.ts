import { defineConfig } from 'vitest/config';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Cobertura de integración (change `db-contract-testing-update`, G9).
//
// Config SEPARADA de `vitest.config.ts` a propósito:
//   - `vitest.config.ts` declara thresholds unitarios (globales + globs). Con
//     `--coverage` Vitest los aplicaría también a la suite de integración y el
//     job fallaría por un umbral que no le corresponde (Fowler: integración se
//     recolecta, no se gatea).
//   - `reportsDirectory` separado evita pisar `tests/coverage` (unitario).
//   - El lcov lo consume Sonar (`ci-stage4-sonar-quality-gate`). Los thresholds
//     de integración viven en `.coverage-policy.json`
//     (`thresholds.server.integration`) y los enforce
//     `check-coverage.mjs --type integration` (change
//     `ci-coverage-enforcement-improvements`).
export default defineConfig({
  test: {
    root: __dirname,
    environment: 'node',
    pool: 'forks',
    // Seed de BD + contenedor Floci efímero (change `ci-testcontainers`): el job
    // `test-integration` de CI usa esta config para la corrida full con cobertura.
    globalSetup: [
      './tests/setupGlobal.ts',
      './tests/testcontainers/floci-container.js',
    ],
    setupFiles: ['./tests/setupTest.ts'],
    include: ['tests/integration/**/*.integration.test.{js,ts}'],
    testTimeout: 30000,
    hookTimeout: 15000,
    teardownTimeout: 5000,
    reporters: ['default'],
    coverage: {
      provider: 'v8',
      // lcov para Sonar; json-summary para que el guard presence-only pueda
      // comprobar que el reporte no está vacío sin parsear lcov.
      reporter: ['lcov', 'json-summary'],
      reportsDirectory: './tests/coverage-integration',
      include: ['src/**/*.{ts,js}'],
      exclude: [
        'src/**/*.unit.test.*',
        'src/**/*.integration.test.*',
        'src/**/*.d.ts',
        'src/**/__tests__/**',
        'src/bin/**',
      ],
      // Los thresholds de integración viven en `.coverage-policy.json`; este
      // config no declara thresholds unitarios para no mezclar tipos.
      thresholds: {},
    },
  },
});
