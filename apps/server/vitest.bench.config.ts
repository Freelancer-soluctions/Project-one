import { defineConfig } from 'vitest/config';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Config dedicada de benchmarks (change `ci-unit-test-optimization`, D6).
// `pool: 'forks'` porque `vitest bench` se cuelga con `pool: 'threads'` en
// Vitest 5.1.2. Sin `globalSetup` para no depender de PostgreSQL.
export default defineConfig({
  test: {
    root: __dirname,
    environment: 'node',
    pool: 'forks',
    benchmark: {
      include: ['src/**/*.bench.ts'],
    },
  },
});
