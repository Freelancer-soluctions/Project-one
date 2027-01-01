/* eslint-disable vitest/no-identical-title, vitest/expect-expect, vitest/valid-title -- bench fixture calls (`bench(...)`) are misread as test titles */
import { expect, test } from 'vitest';
import { parseMentions } from './mentionParser.js';

const SAMPLE =
  'Hello @alice and @bob, please review @alice and @carol before @dave ships it. ' +
  'Another line with @erin and @frank.';

const BASELINE = 'src/modules/notes/utils/mentionParser.baseline.json';

/**
 * Benchmark de `parseMentions` contra baseline commiteada.
 * Regenerar baseline: `BENCH_WRITE_BASELINE=1 npx vitest bench`.
 * Threshold de regresión: `BENCH_MAX_REGRESSION_PCT` (default 50%).
 */
test('parseMentions — no regression vs baseline', async ({ bench }) => {
  const run = () => {
    parseMentions(SAMPLE);
  };

  // Modo regeneración de baseline: solo ejecuta y escribe el resultado.
  if (process.env['BENCH_WRITE_BASELINE'] === '1') {
    const current = bench('parseMentions', { writeResult: BASELINE }, run);
    await current.run();
    return;
  }

  const current = bench('parseMentions', run);
  const baseline = bench.from('parseMentions baseline', BASELINE);
  const results = await bench.compare(current, baseline);

  const currentMean = results.get('parseMentions').latency.mean;
  const baselineMean = results.get('parseMentions baseline').latency.mean;
  const maxRegression =
    Number(process.env['BENCH_MAX_REGRESSION_PCT'] ?? 50) / 100;

  expect(currentMean).toBeLessThanOrEqual(baselineMean * (1 + maxRegression));
});
