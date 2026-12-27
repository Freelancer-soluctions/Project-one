import { defineConfig, mergeConfig } from 'vitest/config';
import baseConfig from './vitest.config.ts';

// Config DEDICADA de tests de integración (change `ci-testcontainers`).
//
// Extiende `vitest.config.ts` vía `mergeConfig` y añade el setup/teardown del
// contenedor Floci SOLO a las corridas de integración. La config compartida
// (`vitest.config.ts`) no se modifica: unit, coverage, changed, regression y
// prepush no fuerzan Docker.
//
// Vitest 4 no tiene clave `test.globalTeardown`: el archivo de `globalSetup`
// exporta `setup` y `teardown` en el mismo módulo, y Vitest invoca `teardown`
// al final de la corrida (éxito o fallo). `mergeConfig` concatena arrays, así
// que `globalSetup` conserva `./tests/setupGlobal.ts` (seed de BD) y añade el
// setup de Testcontainers.
export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      globalSetup: ['./tests/testcontainers/floci-container.js'],
    },
  })
);
