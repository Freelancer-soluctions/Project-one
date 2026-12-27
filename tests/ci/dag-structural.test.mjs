import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import yaml from 'js-yaml';
import { describe, it, expect } from 'vitest';

const ROOT = resolve(process.cwd());
const CI_PATH = resolve(ROOT, '.github/workflows/ci.yml');
const LAYER_BUDGET = 12;

function loadCi() {
  const raw = readFileSync(CI_PATH, 'utf8');
  return yaml.load(raw);
}

describe('DAG structural invariants (ci.yml)', () => {
  const ci = loadCi();
  const jobs = ci.jobs || {};

  it('parses ci.yml with at least one job', () => {
    expect(Object.keys(jobs).length).toBeGreaterThan(0);
  });

  // 3.4 — timeout invariant: every job has timeout-minutes
  it('every job declares timeout-minutes', () => {
    const missing = Object.keys(jobs).filter((name) => {
      const j = jobs[name];
      if (!j) return true;
      if (j.uses) return false; // reusable workflow call: timeout lives in the called workflow
      return typeof j['timeout-minutes'] !== 'number';
    });
    expect(
      missing,
      `jobs without timeout-minutes: ${missing.join(', ')}`
    ).toEqual([]);
  });

  // 3.7 — acyclicity: needs graph is a DAG
  it('dependency graph (needs) is acyclic', () => {
    const visiting = new Set();
    const visited = new Set();
    function dfs(node, stack) {
      if (visited.has(node)) return false;
      if (visiting.has(node)) return true; // cycle
      visiting.add(node);
      const deps = Array.isArray(jobs[node]?.needs)
        ? jobs[node].needs
        : jobs[node]?.needs
          ? [jobs[node].needs]
          : [];
      for (const dep of deps) {
        if (dfs(dep, stack)) return true;
      }
      visiting.delete(node);
      visited.add(node);
      return false;
    }
    const cycleNodes = Object.keys(jobs).filter((n) => dfs(n));
    expect(
      cycleNodes,
      `cycle detected involving: ${cycleNodes.join(', ')}`
    ).toEqual([]);
  });

  // 3.8 — layer budget: critical path (longest needs chain) <= LAYER_BUDGET
  it(`critical path (longest needs chain) <= ${LAYER_BUDGET} layers`, () => {
    const memo = new Map();
    function depth(name) {
      if (memo.has(name)) return memo.get(name);
      const deps = Array.isArray(jobs[name]?.needs)
        ? jobs[name].needs
        : jobs[name]?.needs
          ? [jobs[name].needs]
          : [];
      const d =
        deps.length === 0 ? 1 : 1 + Math.max(...deps.map((d) => depth(d)));
      memo.set(name, d);
      return d;
    }
    const maxDepth = Math.max(...Object.keys(jobs).map(depth));
    expect(maxDepth).toBeLessThanOrEqual(LAYER_BUDGET);
  });

  // 1.5 + 3.6 — cancel-semantics invariant: gate aggregators have !cancelled() in if
  const GATE_AGGREGATORS = [
    'prebuild-governance-complete',
    'prebuild-quality-complete',
    'prebuild-security-complete',
    'prebuild-tests-complete',
    'build-complete',
    'postbuild-tests-complete',
    'postbuild-security-complete',
    'postbuild-analysis-complete',
    'ci-complete',
  ];
  it('gate aggregators include both !cancelled() and always() in their if condition', () => {
    const bad = GATE_AGGREGATORS.filter((name) => {
      const j = jobs[name];
      if (!j) return true;
      const ifCond = String(j.if || '');
      return !ifCond.includes('!cancelled()') || !ifCond.includes('always()');
    });
    expect(
      bad,
      `gate aggregators missing !cancelled()/always(): ${bad.join(', ')}`
    ).toEqual([]);
  });

  it('zombie-workflow-guard is classified as evidence (always())', () => {
    const j = jobs['zombie-workflow-guard'];
    expect(j).toBeDefined();
    expect(String(j.if || '')).toContain('always()');
  });

  // Aggregator coverage: each aggregator's needs must equal the explicit
  // tier membership below (contract snapshot). If ci.yml changes, this test
  // fails on purpose so the mapping is consciously updated.
  const AGGREGATOR_TIER_MEMBERS = {
    'prebuild-governance-complete': [
      'toolchain-verify',
      'verify-signatures',
      'commit-lint',
      'dco',
      'sast',
      'config-drift',
    ],
    'prebuild-quality-complete': [
      'repo-discovery',
      'client-lint',
      'client-format-check',
      'client-typecheck',
      'client-complexity',
      'client-dead-code',
      'client-import-bounds',
      'server-lint',
      'server-format-check',
      'server-typecheck',
      'server-complexity',
      'server-dead-code',
      'server-import-bounds',
      'e2e-lint',
      'e2e-format-check',
      'db-contract',
      'validate-pipeline',
      'api-contract',
      'api-breaking-changes',
      'frontend-budgets',
      'root-manifest-guard',
      'feature-flags-guard',
      'openspec-validate',
      'docs-validation',
    ],
    'prebuild-security-complete': [
      'secrets',
      'scancode-license-pr-diff',
      'lockfile-audit',
      'checkov-iac',
      'containerfile-lint',
      'actionlint-advisory',
      'zizmor-advisory',
      'typosquat-guarddog',
      'security-exceptions-check',
    ],
    'prebuild-tests-complete': [
      'test-discovery',
      'test-unit-client',
      'test-unit-server',
      'client-coverage',
      'server-coverage',
      'property-tests',
      'snapshot-update-gate',
      'client-snapshot-size',
      'snapshot-pr-diff',
      'snapshot-coverage',
      'coverage-floor-guard',
      'coverage-full-gate',
      'test-integration-narrow',
    ],
    'build-complete': ['repo-discovery', 'client-build', 'server-build'],
    'postbuild-tests-complete': [
      'repo-discovery',
      'build-complete',
      'test-integration',
      'test-smoke',
      'image-boot-smoke',
      'contract-pact-consumer',
      'contract-pact',
      'a11y-gate',
      'visual-regression',
      'e2e-critical',
      'e2e',
    ],
    'postbuild-security-complete': [
      'repo-discovery',
      'build-complete',
      'security-functional',
      'schemathesis-blackbox',
      'zap-baseline',
      'image-secret-scan',
      'container-hardening',
    ],
    'postbuild-analysis-complete': [
      'repo-discovery',
      'build-complete',
      'client-sonarqube',
      'server-sonarqube',
    ],
    'ci-complete': [
      'prebuild-governance-complete',
      'prebuild-quality-complete',
      'prebuild-security-complete',
      'prebuild-tests-complete',
      'build-complete',
      'postbuild-tests-complete',
      'postbuild-security-complete',
      'postbuild-analysis-complete',
      'zombie-workflow-guard',
      'repo-discovery',
    ],
  };
  it('aggregators cover exactly their tier members (needs == tier)', () => {
    const bad = [];
    for (const [agg, expected] of Object.entries(AGGREGATOR_TIER_MEMBERS)) {
      const j = jobs[agg];
      if (!j) {
        bad.push(`${agg}: missing job`);
        continue;
      }
      const needs = Array.isArray(j.needs) ? j.needs : j.needs ? [j.needs] : [];
      const a = [...needs].sort();
      const b = [...expected].sort();
      if (JSON.stringify(a) !== JSON.stringify(b)) {
        bad.push(
          `${agg}: needs mismatch (got ${needs.length}, expected ${expected.length})`
        );
      }
      for (const n of needs)
        if (!jobs[n]) bad.push(`${agg}: unknown need ${n}`);
    }
    expect(bad, bad.join('; ')).toEqual([]);
  });

  // test-discovery must be a dependency of prebuild-tests-complete (so its
  // failure surfaces instead of silently skipping the tier-1 tests).
  it('prebuild-tests-complete depends on test-discovery', () => {
    const j = jobs['prebuild-tests-complete'];
    const needs = Array.isArray(j.needs) ? j.needs : j.needs ? [j.needs] : [];
    expect(needs).toContain('test-discovery');
  });

  // ci-snapshot-test-optimization: el VRT pilot reutiliza el job existente y no
  // añade un config ni un job VRT paralelo.
  it('uses only the existing visual-regression job and config for VRT', () => {
    const vrtJobs = Object.keys(jobs).filter((name) =>
      /visual|vrt/i.test(name)
    );
    expect(vrtJobs).toEqual(['visual-regression']);
    expect(JSON.stringify(jobs['visual-regression'])).toContain(
      'playwright.visual.config.js'
    );
  });

  // 3.5 — needs-if coherence: jobs referencing repo-discovery.outputs declare needs: repo-discovery
  it('jobs referencing repo-discovery.outputs declare repo-discovery in needs', () => {
    const offenders = [];
    for (const [name, j] of Object.entries(jobs)) {
      if (!j) continue;
      const text = JSON.stringify(j);
      if (!text.includes('repo-discovery.outputs')) continue;
      const needs = Array.isArray(j.needs) ? j.needs : j.needs ? [j.needs] : [];
      if (!needs.includes('repo-discovery')) offenders.push(name);
    }
    expect(
      offenders,
      `jobs reading repo-discovery.outputs without declaring needs: ${offenders.join(', ')}`
    ).toEqual([]);
  });
});
