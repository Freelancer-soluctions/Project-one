import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const repoRoot = join(import.meta.dirname, '..', '..');

function readWorkflow(relativePath) {
  return {
    source: readFileSync(join(repoRoot, relativePath), 'utf8'),
    relativePath,
  };
}

const nightly = readWorkflow('.github/workflows/coverage-mutation-nightly.yml');
const pr = readWorkflow('.github/workflows/mutation-pr.yml');

describe('PBT_NUMRUNS coordination in mutation workflows', () => {
  it('sets PBT_NUMRUNS=100 in every mutation job that executes property tests', () => {
    const nightlyDoc = parse(nightly.source);
    const prDoc = parse(pr.source);
    expect(nightlyDoc.jobs['mutation-shard'].env.PBT_NUMRUNS).toBe('100');
    expect(
      nightlyDoc.jobs['mutation-dry-run'].steps.find((step) =>
        String(step.name ?? '').includes('Run unit suite')
      ).env.PBT_NUMRUNS
    ).toBe('100');
    expect(prDoc.jobs['mutation-pr-diff'].env.PBT_NUMRUNS).toBe('100');
  });

  it('documents the value and its kill-rate vs runtime trade-off', () => {
    for (const workflow of [nightly, pr]) {
      const anchor = workflow.relativePath.includes('nightly')
        ? workflow.source.indexOf('mutation-shard:')
        : workflow.source.indexOf('mutation-pr-diff:');
      const index = workflow.source.indexOf('PBT_NUMRUNS', anchor);
      const context = workflow.source.slice(
        Math.max(0, index - 700),
        index + 200
      );
      expect(context).toMatch(/(kill|mutant)/i);
      expect(context).toMatch(/runtime/i);
      expect(context).toMatch(/100/);
    }
  });
});
