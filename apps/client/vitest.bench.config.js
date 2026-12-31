import path from 'path';
import { fileURLToPath } from 'url';

import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Config dedicada de benchmarks (change `ci-unit-test-optimization`, D6).
// `pool: 'forks'` porque `vitest bench` se cuelga con `pool: 'threads'` en
// Vitest 5.1.2. `environment: 'node'` porque los benchmarks no tocan el DOM.
export default defineConfig({
  test: {
    root: __dirname,
    environment: 'node',
    pool: 'forks',
    benchmark: {
      include: ['src/**/*.bench.{js,jsx}'],
    },
  },
});
