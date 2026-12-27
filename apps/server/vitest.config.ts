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
        // `lcov` lo consume Sonar (change `db-contract-testing-update`): el
        // unitario y el de integración comparten formato, distinto directorio.
        reporter: ['text', 'json-summary', 'lcov'],
        reportsDirectory: './tests/coverage',
        thresholds: {
          // PISO GLOBAL — describe el conjunto del workspace medido hoy: los 25
          // ficheros que la suite unitaria realmente carga (v8 solo contabiliza
          // archivos importados en el run). Lo fija `npm run coverage:ratchet` a
          // la cobertura medida; solo sube, nunca baja. Es un piso intermedio
          // (~61-65% en las cuatro métricas) porque la mayor parte del código son
          // DAO/servicios sin tests unitarios; la granularidad de abajo es lo que
          // evita que ese número oculte las áreas buenas.
          statements: 60.8,
          branches: 64.48,
          functions: 64.81,
          lines: 61.49,

          // GRANULARIDAD ALTA — el piso global se queda donde esté y las áreas ya
          // sólidas se blindan aparte, para que el total siga siendo comparable.
          // `check-coverage.mjs` aplica estos mínimos per-file. Vitest 4.1.11
          // solo procesa los thresholds `perFile` definidos top-level y evalúa
          // los de globs en agregado, así que no repetir `perFile` dentro de
          // estos globs evita dos veredictos distintos. Estos valores los sube
          // `npm run coverage:ratchet` a la cobertura medida de cada área.
          'src/modules/**/schemas/**': {
            statements: 100,
            branches: 100,
            functions: 100,
            lines: 100,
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
