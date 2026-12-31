import path from 'path';
import { fileURLToPath } from 'url';

import { defineConfig, mergeConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

import sharedConfig from '../../config/vitest/vitest.shared.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcPath = path.resolve(__dirname, './src');

// ORDEN IMPORTANTE: `mergeConfig(shared, defineConfig({...}))`, NO
// `defineConfig(mergeConfig(...))`. El `autoUpdate` de thresholds de Vitest reescribe
// el config con magicast y solo reconoce tres formas: `export default {test:{}}`,
// `defineConfig({...})` y `mergeConfig(..., defineConfig({...}))`. Con la forma
// invertidalanza "Failed to update coverage thresholds. Configuration file is too
// complex.", que es lo que rompía `npm run coverage:ratchet`.
export default mergeConfig(
  sharedConfig,
  defineConfig({
    plugins: [react()],
    resolve: {
      alias: {
        '@': srcPath,
      },
    },
    test: {
      root: __dirname,
      environment: 'jsdom',
      css: true,
      // Paralelización CI (change `ci-unit-test-optimization`, D2): `pool` por
      // defecto (`forks` en Vitest 5) con `maxWorkers: 2` en CI. `isolate: true` se mantiene explícito para evitar
      // race conditions por estado compartido: `isolate: false` se eliminó a propósito el
      // 2026-10-03 por el mismo motivo que en `apps/server/vitest.config.js`: con el registro
      // de módulos compartido el `vi.mock` del primer fichero de test se cachea y pisa al de
      // los siguientes, haciendo que el resultado dependa del ORDEN de ejecución. Ver el
      // requirement "Vitest CI runs keep module isolation" de `ci-flaky-retry`. El cliente no
      // sufría el síntoma (26/26 con y sin), pero mantener la divergencia sería dejar la
      // trampa armada para el próximo test que mockee un módulo compartido.
      isolate: true,
      detectAsyncLeaks: true,
      // F1 (change ci-tia-gaps-implementation): persistir mapping test→source.
      experimental: { recordDependencies: true },
      // F5: blind spots de --changed (prisma/fixtures/fs-read) fuerzan re-run.
      forceRerunTriggers: ['**/prisma/**', '**/fixtures/**', '**/*.fixture.*'],
      logHeapUsage: true,
      ...(process?.env?.CI === 'true' ? { maxWorkers: 2 } : {}),
      allowOnly: process?.env?.CI !== 'true',
      reporters: ['default', 'hanging-process'],
      coverage: {
        // `lcov` lo consume Sonar (change `ci-stage4-sonar-quality-gate`):
        // `coverage/lcov.info` se combina con la cobertura de integración del
        // server antes del scan.
        reporter: ['text', 'json-summary', 'lcov'],
        include: ['src/**/*.{js,jsx,ts,tsx}'],
        exclude: ['node_modules/', 'tests/', '**/*.config.js'],
        thresholds: {
          // PISO GLOBAL — describe el conjunto del workspace. EXCEPCIÓN DOCUMENTADA
          // (change `client-snapshot-testing`, 2026-10-09, aprobada por usuario): el piso
          // 87.02/62.16/69.14/87.7 se calibró sobre un universo de 262 statements
          // (`e7644d08`); el universo actual es de 2042 statements/109 ficheros y la
          // cobertura absoluta subió 5.8× (228→1316) con los tests snapshot F0-F3, por lo
          // que el porcentaje bajó aunque el código cubierto creció. Se hace re-baseline
          // a los valores medidos reales; la política 'solo sube' queda excepcionada para
          // este cambio. Universo estabilizado con `coverage.include` (change
          // ci-coverage-include-universe, 2026-12-30).
          // PISO GLOBAL — con coverage.include (change ci-coverage-include-universe)
          // el universo ahora incluye archivos no importados (0%), por lo que el
          // piso baja a los valores medidos. Absorbido via excepción auditada en
          // .coverage-baseline.json. Se añaden además globs por módulo
          // (`coverage-module-floors`, change ci-coverage-enforcement-improvements)
          // generados por scripts/ci/coverage-module-floors.mjs.
          statements: 65.05,
          branches: 52.78,
          functions: 55.07,
          lines: 65.32,

          // GRANULARIDAD ALTA — el piso global queda donde esté y las áreas ya sólidas se
          // blindan por separado, para que el total siga siendo comparable entre
          // corridas (floor bajo + granularidad alta).
          //
          // El motor Vitest 5.1.2 evalúa los umbrales de globs en agregado e
          // ignora `perFile` dentro de cada glob. El gate local y los jobs de
          // coverage aplican esos mínimos por fichero mediante
          // `scripts/ci/check-coverage.mjs`, único enforcer per-file.
          //
          // Estos valores los sube `npm run coverage:ratchet` a la cobertura medida
          // de cada área. Con coverage.include, los archivos no importados entran a
          // 0%, por lo que el piso per-file de cada glob baja a 0 (medido). Se
          // absorbe via excepción auditada; re-subir con ratchet cuando haya tests.
          'src/lib/**': {
            statements: 0,
            branches: 0,
            functions: 0,
            lines: 0,
            perFile: true,
          },
          'src/config/**': {
            statements: 0,
            branches: 0,
            functions: 0,
            lines: 0,
            perFile: true,
          },
          'src/hooks/**': {
            statements: 0,
            branches: 0,
            functions: 0,
            lines: 0,
            perFile: true,
          },
          // Área heterogénea (table.jsx functions 62.5, button.jsx branches 66.66):
          // se exige el AGREGADO del área, no cada fichero. Sin `perFile` a propósito.
          'src/components/ui/**': {
            statements: 0,
            branches: 0,
            functions: 0,
            lines: 0,
          },
          // coverage-module-floors:start
          'src/modules/attendance/**': {
            statements: 71.42,
            branches: 45.05,
            functions: 60.52,
            lines: 72.47,
          },
          'src/modules/auth/**': {
            statements: 21.05,
            branches: 0,
            functions: 13.63,
            lines: 21.42,
          },
          'src/modules/clientOrder/**': {
            statements: 82,
            branches: 77.61,
            functions: 73.49,
            lines: 82.29,
          },
          'src/modules/clients/**': {
            statements: 80.82,
            branches: 56.86,
            functions: 69.81,
            lines: 80.29,
          },
          'src/modules/employeeCatalogs/**': {
            statements: 90.29,
            branches: 59.64,
            functions: 82.97,
            lines: 90.76,
          },
          'src/modules/employees/**': {
            statements: 87.09,
            branches: 74.07,
            functions: 79.41,
            lines: 87.15,
          },
          'src/modules/events/**': {
            statements: 92.02,
            branches: 77.27,
            functions: 83.33,
            lines: 92.85,
          },
          'src/modules/expenses/**': {
            statements: 76.52,
            branches: 45.13,
            functions: 64.44,
            lines: 76.84,
          },
          'src/modules/home/**': {
            statements: 70.58,
            branches: 50.56,
            functions: 51.35,
            lines: 71.27,
          },
          'src/modules/inventoryMovement/**': {
            statements: 77.91,
            branches: 52.17,
            functions: 67.18,
            lines: 77.21,
          },
          'src/modules/news/**': {
            statements: 53.26,
            branches: 28,
            functions: 44.3,
            lines: 51.61,
          },
          'src/modules/notes/**': {
            statements: 50.11,
            branches: 40.7,
            functions: 38.75,
            lines: 51.23,
          },
          'src/modules/payroll/**': {
            statements: 82.91,
            branches: 51.51,
            functions: 77.14,
            lines: 84.16,
          },
          'src/modules/performanceEvaluation/**': {
            statements: 55.44,
            branches: 24.74,
            functions: 46.25,
            lines: 55,
          },
          'src/modules/permission/**': {
            statements: 85.04,
            branches: 55.38,
            functions: 80.8,
            lines: 85.64,
          },
          'src/modules/products/**': {
            statements: 34.19,
            branches: 30.7,
            functions: 27.27,
            lines: 33.72,
          },
          'src/modules/providerOrder/**': {
            statements: 83.82,
            branches: 66.26,
            functions: 74.71,
            lines: 83.58,
          },
          'src/modules/providers/**': {
            statements: 59.63,
            branches: 17.56,
            functions: 52.23,
            lines: 59.49,
          },
          'src/modules/purchase/**': {
            statements: 41.38,
            branches: 30,
            functions: 36.11,
            lines: 41.73,
          },
          'src/modules/sales/**': {
            statements: 40.44,
            branches: 30.76,
            functions: 33.79,
            lines: 41.32,
          },
          'src/modules/settings/**': {
            statements: 19.62,
            branches: 28.94,
            functions: 13.79,
            lines: 20.58,
          },
          'src/modules/settingsProductCategories/**': {
            statements: 34.91,
            branches: 9.45,
            functions: 26.08,
            lines: 35.22,
          },
          'src/modules/stock/**': {
            statements: 54.95,
            branches: 27.17,
            functions: 44.82,
            lines: 53.92,
          },
          'src/modules/users/**': {
            statements: 36.47,
            branches: 22.33,
            functions: 30.3,
            lines: 34.78,
          },
          'src/modules/vacation/**': {
            statements: 83.87,
            branches: 67.62,
            functions: 84.7,
            lines: 83.5,
          },
          'src/modules/warehouse/**': {
            statements: 85.81,
            branches: 51.61,
            functions: 76.27,
            lines: 85.81,
          },
          // coverage-module-floors:end
        },
      },
      include: [
        'src/**/*.unit.test.{js,jsx}',
        'src/**/*.ui.test.{js,jsx}',
        'src/**/*.integration.test.{js,jsx}',
      ],
      setupFiles: ['./tests/setup/setupTest.js'],
      // Custom serializers para campos volátiles (change
      // `ci-snapshot-test-optimization`, D5): strippean UUIDs, timestamps ISO
      // y random keys en serialization time sin tocar ids deterministas.
      snapshotSerializers: [
        path.resolve(__dirname, './src/test/serializers/volatileFields.js'),
      ],
      // Presupuesto de salida por snapshot: un snapshot gigante es un snapshot
      // que nadie revisa. Con la segmentación de `snapshot-gates` (tasks.md
      // 4.5: entradas por celda/control, todas < 50 líneas) se fijó en 25000
      // y se re-verifica con la suite completa (tasks.md 4.6): cero
      // marcadores de truncamiento (`…`) en los snapshots generados. El valor
      // 25000 es el canónico (reconciliado en `ci-snapshot-test-optimization`,
      // task 8.2: antes el spec decía 10000 y la prosa 100000).
      snapshotFormat: { maxOutputLength: 25000 },
      update: process.env.CI ? 'none' : 'new',
      testTimeout: 30000,
      hookTimeout: 15000,
      teardownTimeout: 5000,
    },
  })
);
