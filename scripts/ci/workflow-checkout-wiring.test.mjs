// scripts/ci/workflow-checkout-wiring.test.mjs
// Verifica que todo job en .github/workflows/*.yml que ejecuta
// `node scripts/ci/*.mjs` declare un paso `actions/checkout`.
// Previene regresiones del checkout faltante (issue MODULE_NOT_FOUND).
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..'
);
const WORKFLOWS = path.join(ROOT, '.github', 'workflows');

describe('workflow checkout wiring', () => {
  const workflowFiles = readdirSync(WORKFLOWS).filter(
    (f) => f.endsWith('.yml') || f.endsWith('.yaml')
  );

  for (const file of workflowFiles) {
    it(`${file}: jobs running node scripts/ci/*.mjs have actions/checkout`, () => {
      const workflow = parse(readFileSync(path.join(WORKFLOWS, file), 'utf8'));
      const jobs = workflow.jobs ?? {};
      const violations = [];

      for (const [jobId, job] of Object.entries(jobs)) {
        const steps = job.steps ?? [];
        const runsNodeScript = steps.some(
          (s) =>
            typeof s.run === 'string' &&
            /node\s+scripts\/ci\/\S+\.mjs/.test(s.run)
        );
        if (!runsNodeScript) continue;

        const hasCheckout = steps.some(
          (s) =>
            typeof s.uses === 'string' && s.uses.startsWith('actions/checkout@')
        );
        if (!hasCheckout) {
          violations.push(jobId);
        }
      }

      expect(
        violations,
        `Jobs sin actions/checkout que ejecutan node scripts/ci/*.mjs: ${violations.join(', ')}`
      ).toEqual([]);
    });
  }
});
