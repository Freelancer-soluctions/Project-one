import { defineConfig, mergeConfig } from 'vitest/config';
import path from 'path';
import { fileURLToPath } from 'url';
import sharedConfig from '../../config/vitest/vitest.shared.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Config DEDICADA de la integración estrecha (change `ci-stage2-narrow-integration`).
//
// - No se toca `vitest.config.ts`: forzar Testcontainers/Docker en unit, coverage,
//   changed, regression o prepush los ralentizaría sin necesidad (design D2).
// - `globalSetup` levanta PostgreSQL y aplica migraciones; la URL se inyecta con
//   `provide`/`inject` para que los tests la asignen a DATABASE_URL antes de
//   importar `src/config/db.ts`.
// - `tests/setupGlobal.ts` (seed de la BD local) NO se usa: el contenedor es
//   desechable y cada test crea sus propios datos.
export default mergeConfig(
  sharedConfig,
  defineConfig({
    test: {
      root: __dirname,
      environment: 'node',
      pool: 'forks',
      globalSetup: ['./tests/narrow/globalSetup.ts'],
      setupFiles: ['./tests/setupTest.ts'],
      include: ['src/**/*.narrow.integration.test.ts'],
      // Los archivos comparten una única base de datos; ejecutarlos en serie
      // evita que un TRUNCATE de un archivo borre filas de otro (change
      // `ci-narrow-integration-gaps`, tarea 2.1).
      fileParallelism: false,
      testTimeout: 30000,
      // El arranque/parada del contenedor y las migraciones viven en globalSetup,
      // pero se da margen al primer test que importa el cliente Prisma.
      hookTimeout: 60000,
      teardownTimeout: 30000,
      reporters: ['default'],
    },
  })
);
