import baseConfig from './stryker.config.mjs';

/**
 * PR diff-scoped mutation testing (change `ci-mutation-pr-diff`).
 *
 * ADVISORY only: never a merge gate and never a full sweep on a PR. The
 * workflow invokes Stryker with `--incremental --force --mutate <file:lines>`
 * from the PR diff; `--mutate` overrides the nightly scope from the base
 * config. Reports and incremental state live under `reports/mutation-pr/` so
 * they never mix with the nightly `reports/mutation/` artifacts or cache.
 * Thresholds keep `break: null` (advisory, no absolute score failure).
 */
export default {
  ...baseConfig,
  incrementalFile: 'reports/mutation-pr/stryker-incremental.json',
  jsonReporter: { fileName: 'reports/mutation-pr/mutation.json' },
  htmlReporter: { fileName: 'reports/mutation-pr/index.html' },
};
