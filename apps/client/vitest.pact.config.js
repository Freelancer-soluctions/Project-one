import path from 'path';
import { fileURLToPath } from 'url';

import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Consumer-driven contracts (change `ci-contract-pact`). Config separada del
// suite principal: Pact necesita `environment: node` (mock server HTTP), no
// jsdom, y escribe los pacts versionados en `contracts/pacts/` en la raíz del
// monorepo (fuente que consume la verificación del proveedor).
export default defineConfig({
  test: {
    root: __dirname,
    environment: 'node',
    pool: 'forks',
    include: ['contract/**/*.pact.test.js'],
    testTimeout: 30000,
    hookTimeout: 15000,
  },
});
