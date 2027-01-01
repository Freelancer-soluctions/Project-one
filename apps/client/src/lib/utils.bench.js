/* eslint-disable vitest/no-identical-title, vitest/expect-expect, vitest/valid-title -- bench fixture calls (`bench(...)`) are misread as test titles */
import { expect, test } from 'vitest';

import { cn } from './utils.js';

const SAMPLE = [
  'flex items-center justify-between gap-2',
  'rounded-md border border-input bg-background px-3 py-2 text-sm',
  'text-foreground shadow-sm transition-colors hover:bg-accent',
  'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
];

const BASELINE = 'src/lib/utils.baseline.json';

/**
 * Benchmark de `cn` (merge de clases Tailwind) contra baseline commiteada.
 * Regenerar baseline: `BENCH_WRITE_BASELINE=1 npx vitest bench`.
 * Threshold de regresión: `BENCH_MAX_REGRESSION_PCT` (default 50%).
 */
test('cn — no regression vs baseline', async ({ bench }) => {
  const run = () => {
    cn(...SAMPLE);
  };

  if (process.env.BENCH_WRITE_BASELINE === '1') {
    const current = bench('cn', { writeResult: BASELINE }, run);
    await current.run();
    return;
  }

  const current = bench('cn', run);
  const baseline = bench.from('cn baseline', BASELINE);
  const results = await bench.compare(current, baseline);

  const currentMean = results.get('cn').latency.mean;
  const baselineMean = results.get('cn baseline').latency.mean;
  const maxRegression =
    Number(process.env.BENCH_MAX_REGRESSION_PCT ?? 50) / 100;

  expect(currentMean).toBeLessThanOrEqual(baselineMean * (1 + maxRegression));
});
