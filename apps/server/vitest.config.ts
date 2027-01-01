import { defineConfig, mergeConfig } from 'vitest/config';
import path from 'path';
import { fileURLToPath } from 'url';
import sharedConfig from '../../config/vitest/vitest.shared.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ORDEN IMPORTANTE: `mergeConfig(shared, defineConfig({...}))`, NO
// `defineConfig(mergeConfig(...))`. El `autoUpdate` de thresholds de Vitest reescribe
// el config con magicast y solo reconoce tres formas: `export default {test:{}}`,
// `defineConfig({...})` y `mergeConfig(..., defineConfig({...}))`. Con la forma
// invertida lanza "Failed to update coverage thresholds. Configuration file is too
// complex.", que es lo que rompía `npm run coverage:ratchet`.
export default mergeConfig(
  sharedConfig,
  defineConfig({
    test: {
      root: __dirname,
      environment: 'node',
      // F1 (change ci-tia-gaps-implementation): persistir mapping test→source.
      experimental: { recordDependencies: true },
      // F5: blind spots de --changed (prisma/fixtures/fs-read) fuerzan re-run.
      forceRerunTriggers: ['**/prisma/**', '**/fixtures/**', '**/*.fixture.*'],
      // Paralelización CI (change `ci-unit-test-optimization`, D2): `pool: 'threads'`
      // con workers múltiples en CI. `isolate: true` se mantiene explícito.
      pool: 'threads',
      isolate: true,
      detectAsyncLeaks: true,
      logHeapUsage: true,
      // RUTA, no import. Vitest 4 resuelve cada entrada de `globalSetup` con
      // `resolvePath()` → `pathe.normalizeWindowsPath()`, que llama `.replace()`
      // sobre el valor: pasar la función importada (antes `import seedDb from
      // './tests/setupGlobal.js'` + `globalSetup: [seedDb]`) lo hacia fallar con
      // `TypeError: input.replace is not a function` al ARRANCAR el servidor de
      // Vitest, con o sin `--coverage`. Como `test-unit-server` es FASE 1 advisory
      // (`continue-on-error: true`), ese fallo quedaba invisible en CI: el job
      // salía rojo y nadie lo leía, y la suite server no llegaba a correr.
      globalSetup: ['./tests/setupGlobal.ts'],
      allowOnly: process?.env?.CI !== 'true',
      // CI corre con `maxWorkers: 2`, `pool: 'threads'` y `retry: 2`.
      //
      // `isolate: false` se elimino a proposito (2026-10-03). Con el registro de modulos
      // compartido, el `vi.mock` del PRIMER test file de un worker se queda cacheado y pisa al
      // de los siguientes: cada fichero declaraba solo el subconjunto de exports que exercise
      // (4, 7, 8, 8 y 11 frente a los 12 reales de `attendee/dao.js`), asi que el resultado
      // dependia del ORDEN de ejecucion. Sintomas: `prisma.events.findUnique is not a function`
      // y `No "findAttendeeById" export is defined on the "./dao.js" mock`, con 41-49 tests
      // rojos en el job `Tests: Unit - Server` y el gate de coverage en rojo por cascada.
      //
      // Coste medido: la suite unit pasa de ~1.2s a ~4.4s (+3.2s) sobre un job de ~2m20s (~2%).
      // A cambio los tests vuelven a ser independientes del orden, que es la propiedad que un
      // gate blocking necesita para que su rojo signifique algo.
      ...(process.env.CI === 'true' ? { maxWorkers: 2, retry: 2 } : {}),
      reporters: ['default', 'hanging-process'],
      outputFile: { blob: './vitest-reports/blob.json' },
      coverage: {
        // Universo de reporte fijado (change `ci-coverage-include-universe`): los
        // archivos de src no importados por ningún test aparecen a 0% y pueden
        // bajar el floor.
        include: ['src/**/*.{js,ts}'],
        // `lcov` lo consume Sonar (change `db-contract-testing-update`): el
        // unitario y el de integración comparten formato, distinto directorio.
        reporter: ['text', 'json-summary', 'lcov'],
        reportsDirectory: './tests/coverage',
        thresholds: {
          // PISO GLOBAL — con coverage.include (change ci-coverage-include-universe)
          // el universo ahora incluye archivos no importados (0%), por lo que el
          // piso baja a los valores medidos. Absorbido via excepción auditada en
          // .coverage-baseline.json. Se añaden además globs por módulo
          // (`coverage-module-floors`, change ci-coverage-enforcement-improvements)
          // generados por scripts/ci/coverage-module-floors.mjs.
          statements: 42.36,
          branches: 43.43,
          functions: 32.32,
          lines: 42.3,

          // GRANULARIDAD ALTA — el piso global se queda donde esté y las áreas ya
          // sólidas se blindan aparte, para que el total siga siendo comparable.
          // `check-coverage.mjs` aplica estos mínimos per-file. Vitest 5.1.2
          // solo procesa los thresholds `perFile` definidos top-level y evalúa
          // los de globs en agregado, así que no repetir `perFile` dentro de
          // estos globs evita dos veredictos distintos. Estos valores los sube
          // `npm run coverage:ratchet` a la cobertura medida de cada área.
          'src/modules/**/schemas/**': {
            statements: 0,
            branches: 100,
            functions: 100,
            lines: 0,
            perFile: true,
          },
          'src/utils/constants/**': {
            statements: 100,
            branches: 100,
            functions: 100,
            lines: 100,
            perFile: true,
          },
          'src/utils/pagination/**': {
            statements: 100,
            branches: 100,
            functions: 100,
            lines: 100,
            perFile: true,
          },
          // coverage-module-floors:start
          'src/modules/attendance/**': {
            statements: 3.79,
            branches: 0,
            functions: 0,
            lines: 3.79,
          },
          'src/modules/auth/**': {
            statements: 1.63,
            branches: 0,
            functions: 0,
            lines: 1.63,
          },
          'src/modules/clientOrder/**': {
            statements: 25.68,
            branches: 36.36,
            functions: 15.38,
            lines: 25.23,
          },
          'src/modules/clients/**': {
            statements: 4.91,
            branches: 0,
            functions: 0,
            lines: 4.91,
          },
          'src/modules/departments/**': {
            statements: 5.08,
            branches: 0,
            functions: 0,
            lines: 5.08,
          },
          'src/modules/employees/**': {
            statements: 20.09,
            branches: 15.59,
            functions: 4.76,
            lines: 20.91,
          },
          'src/modules/events/**': {
            statements: 73.83,
            branches: 76.2,
            functions: 62.74,
            lines: 73.99,
          },
          'src/modules/expenses/**': {
            statements: 6.81,
            branches: 0,
            functions: 0,
            lines: 6.81,
          },
          'src/modules/inventoryMovement/**': {
            statements: 5.76,
            branches: 0,
            functions: 0,
            lines: 5.76,
          },
          'src/modules/news/**': {
            statements: 5.4,
            branches: 0,
            functions: 0,
            lines: 5.4,
          },
          'src/modules/notes/**': {
            statements: 23.39,
            branches: 24.24,
            functions: 15.58,
            lines: 23.42,
          },
          'src/modules/orders/**': {
            statements: 100,
            branches: 83.33,
            functions: 100,
            lines: 100,
          },
          'src/modules/payroll/**': {
            statements: 69.07,
            branches: 50.93,
            functions: 62.85,
            lines: 67.74,
          },
          'src/modules/performanceEvaluation/**': {
            statements: 42.85,
            branches: 63.82,
            functions: 23.07,
            lines: 45.2,
          },
          'src/modules/permission/**': {
            statements: 18.33,
            branches: 3.94,
            functions: 16.66,
            lines: 18.33,
          },
          'src/modules/positions/**': {
            statements: 5.08,
            branches: 0,
            functions: 0,
            lines: 5.08,
          },
          'src/modules/products/**': {
            statements: 2.7,
            branches: 0,
            functions: 0,
            lines: 2.76,
          },
          'src/modules/providerOrder/**': {
            statements: 25.68,
            branches: 36.36,
            functions: 15.38,
            lines: 25.23,
          },
          'src/modules/providers/**': {
            statements: 4.28,
            branches: 0,
            functions: 0,
            lines: 4.28,
          },
          'src/modules/purchase/**': {
            statements: 4.47,
            branches: 0,
            functions: 0,
            lines: 4.58,
          },
          'src/modules/sales/**': {
            statements: 21,
            branches: 24.5,
            functions: 4,
            lines: 20.33,
          },
          'src/modules/security/**': {
            statements: 0,
            branches: 0,
            functions: 0,
            lines: 0,
          },
          'src/modules/settings/**': {
            statements: 69.17,
            branches: 71.42,
            functions: 50,
            lines: 69.17,
          },
          'src/modules/stock/**': {
            statements: 3,
            branches: 0,
            functions: 0,
            lines: 3.06,
          },
          'src/modules/users/**': {
            statements: 8.75,
            branches: 0,
            functions: 0,
            lines: 9.09,
          },
          'src/modules/vacation/**': {
            statements: 31.03,
            branches: 18.38,
            functions: 21.95,
            lines: 33.17,
          },
          'src/modules/warehouse/**': {
            statements: 2.8,
            branches: 0,
            functions: 0,
            lines: 2.83,
          },
          // coverage-module-floors:end
        },
      },
      setupFiles: ['./tests/setupTest.ts'],
      include: [
        'src/**/*.unit.test.{js,ts}',
        'tests/**/*.unit.test.{js,ts}',
        'tests/integration/**/*.integration.test.{js,ts}',
      ],
      testTimeout: 30000,
      hookTimeout: 15000,
      teardownTimeout: 5000,
    },
  })
);
