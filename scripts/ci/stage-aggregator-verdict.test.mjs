import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  STAGE10_TOPOLOGY,
  STAGE11_TOPOLOGY,
  evaluateStageAggregator,
  validateStage10Topology,
  validateStage11Topology,
} from './stage-aggregator-verdict.mjs';

const SCRIPT = fileURLToPath(
  new URL('./stage-aggregator-verdict.mjs', import.meta.url)
);

/** Ejecuta el CLI con un modo, un `needs` y (opcional) un evento dados. */
function runCli({ mode, needs, rawNeeds, event, sonarEnabled, forkPr }) {
  return execFileSync(process.execPath, [SCRIPT, mode], {
    env: {
      ...process.env,
      NEEDS: rawNeeds ?? JSON.stringify(needs ?? {}),
      ...(event === undefined ? {} : { EVENT_NAME: event }),
      ...(sonarEnabled === undefined ? {} : { SONAR_ENABLED: sonarEnabled }),
      ...(forkPr === undefined ? {} : { FORK_PR: forkPr }),
    },
    stdio: 'pipe',
    encoding: 'utf8',
  });
}

function runCliResult(args) {
  try {
    return { status: 0, stdout: runCli(args), stderr: '' };
  } catch (error) {
    return {
      status: error.status,
      stdout: error.stdout ?? '',
      stderr: error.stderr ?? '',
    };
  }
}

const success = { result: 'success' };
const skipped = { result: 'skipped' };

function discovery({
  client = 'false',
  server = 'false',
  shared = 'false',
} = {}) {
  return { result: 'success', outputs: { client, server, shared } };
}

describe('stage-aggregator-verdict (postbuild-tests)', () => {
  it('passes when every job succeeds and the disabled e2e job is skipped', () => {
    const problematic = evaluateStageAggregator({
      mode: 'postbuild-tests',
      needs: {
        'repo-discovery': discovery(),
        'build-complete': success,
        'test-integration': success,
        'test-smoke': success,
        e2e: skipped,
      },
    });

    expect(problematic).toEqual([]);
  });

  it('accepts path-scoped skips when neither server nor shared changed', () => {
    const problematic = evaluateStageAggregator({
      mode: 'postbuild-tests',
      needs: {
        'repo-discovery': discovery(),
        'build-complete': success,
        'test-integration': skipped,
        'test-smoke': skipped,
        e2e: skipped,
      },
    });

    expect(problematic).toEqual([]);
  });

  it('rejects a path-scoped skip when server changed', () => {
    const problematic = evaluateStageAggregator({
      mode: 'postbuild-tests',
      needs: {
        'repo-discovery': discovery({ server: 'true' }),
        'build-complete': success,
        'test-integration': skipped,
        'test-smoke': success,
        e2e: skipped,
      },
    });

    expect(problematic).toEqual(['test-integration: skipped']);
  });

  it('treats contract-pact as server-scoped', () => {
    expect(
      evaluateStageAggregator({
        mode: 'postbuild-tests',
        needs: {
          'repo-discovery': discovery(),
          'contract-pact': skipped,
        },
      })
    ).toEqual([]);

    expect(
      evaluateStageAggregator({
        mode: 'postbuild-tests',
        needs: {
          'repo-discovery': discovery({ server: 'true' }),
          'contract-pact': skipped,
        },
      })
    ).toEqual(['contract-pact: skipped']);
  });

  it('treats contract-pact-consumer as client-scoped', () => {
    expect(
      evaluateStageAggregator({
        mode: 'postbuild-tests',
        needs: {
          'repo-discovery': discovery(),
          'contract-pact-consumer': skipped,
        },
      })
    ).toEqual([]);

    expect(
      evaluateStageAggregator({
        mode: 'postbuild-tests',
        needs: {
          'repo-discovery': discovery({ client: 'true' }),
          'contract-pact-consumer': skipped,
        },
      })
    ).toEqual(['contract-pact-consumer: skipped']);
  });

  it('treats image-boot-smoke as path-scoped (Stage 4 transfer-package consumer)', () => {
    expect(
      evaluateStageAggregator({
        mode: 'postbuild-tests',
        needs: {
          'repo-discovery': discovery(),
          'image-boot-smoke': skipped,
        },
      })
    ).toEqual([]);

    expect(
      evaluateStageAggregator({
        mode: 'postbuild-tests',
        needs: {
          'repo-discovery': discovery({ server: 'true' }),
          'image-boot-smoke': skipped,
        },
      })
    ).toEqual(['image-boot-smoke: skipped']);
  });

  it('accepts a client-scoped skip when client and shared did not change', () => {
    expect(
      evaluateStageAggregator({
        mode: 'postbuild-tests',
        needs: {
          'repo-discovery': discovery(),
          'a11y-gate': skipped,
        },
      })
    ).toEqual([]);
  });

  it('authorizes a skipped e2e-critical only when the client did not change', () => {
    expect(
      evaluateStageAggregator({
        mode: 'postbuild-tests',
        needs: {
          'repo-discovery': discovery(),
          'e2e-critical': skipped,
        },
      })
    ).toEqual([]);

    expect(
      evaluateStageAggregator({
        mode: 'postbuild-tests',
        needs: {
          'repo-discovery': discovery({ client: 'true' }),
          'e2e-critical': skipped,
        },
      })
    ).toEqual(['e2e-critical: skipped']);
  });

  it('authorizes a skipped visual-regression only when the client did not change', () => {
    expect(
      evaluateStageAggregator({
        mode: 'postbuild-tests',
        needs: {
          'repo-discovery': discovery(),
          'visual-regression': skipped,
        },
      })
    ).toEqual([]);

    expect(
      evaluateStageAggregator({
        mode: 'postbuild-tests',
        needs: {
          'repo-discovery': discovery({ client: 'true' }),
          'visual-regression': skipped,
        },
      })
    ).toEqual(['visual-regression: skipped']);
  });

  it('rejects a client-scoped skip when client changed', () => {
    expect(
      evaluateStageAggregator({
        mode: 'postbuild-tests',
        needs: {
          'repo-discovery': discovery({ client: 'true' }),
          'a11y-gate': skipped,
        },
      })
    ).toEqual(['a11y-gate: skipped']);
  });

  it('rejects a client-scoped skip when shared changed', () => {
    expect(
      evaluateStageAggregator({
        mode: 'postbuild-tests',
        needs: {
          'repo-discovery': discovery({ shared: 'true' }),
          'a11y-gate': skipped,
        },
      })
    ).toEqual(['a11y-gate: skipped']);
  });

  it('keeps client-scoped authorization independent from server changes', () => {
    expect(
      evaluateStageAggregator({
        mode: 'postbuild-tests',
        needs: {
          'repo-discovery': discovery({ server: 'true' }),
          'a11y-gate': skipped,
        },
      })
    ).toEqual([]);
  });

  it('rejects a path-scoped skip when shared changed', () => {
    const problematic = evaluateStageAggregator({
      mode: 'postbuild-tests',
      needs: {
        'repo-discovery': discovery({ shared: 'true' }),
        'build-complete': success,
        'test-integration': skipped,
        'test-smoke': skipped,
        e2e: skipped,
      },
    });

    expect(problematic).toEqual([
      'test-integration: skipped',
      'test-smoke: skipped',
    ]);
  });

  it('fails closed when repo-discovery outputs are missing', () => {
    const problematic = evaluateStageAggregator({
      mode: 'postbuild-tests',
      needs: {
        'repo-discovery': { result: 'success' },
        'build-complete': success,
        'test-integration': skipped,
        'test-smoke': skipped,
        e2e: skipped,
      },
    });

    expect(problematic).toEqual([
      'test-integration: skipped',
      'test-smoke: skipped',
    ]);
  });

  it('rejects a skipped mandatory job (build-complete)', () => {
    const problematic = evaluateStageAggregator({
      mode: 'postbuild-tests',
      needs: {
        'repo-discovery': discovery(),
        'build-complete': skipped,
        'test-integration': skipped,
        'test-smoke': skipped,
        e2e: skipped,
      },
    });

    expect(problematic).toEqual(['build-complete: skipped']);
  });

  it('rejects failure and cancelled regardless of change detection', () => {
    const problematic = evaluateStageAggregator({
      mode: 'postbuild-tests',
      needs: {
        'repo-discovery': discovery(),
        'build-complete': success,
        'test-integration': { result: 'failure' },
        'test-smoke': { result: 'cancelled' },
        e2e: skipped,
      },
    });

    expect(problematic).toEqual([
      'test-integration: failure',
      'test-smoke: cancelled',
    ]);
  });

  it('reports a missing result as `missing`', () => {
    const problematic = evaluateStageAggregator({
      mode: 'postbuild-tests',
      needs: { e2e: {} },
    });

    expect(problematic).toEqual(['e2e: missing']);
  });
});

describe('stage-aggregator-verdict (postbuild-analysis)', () => {
  const analysisNeeds = (overrides = {}) => ({
    'repo-discovery': discovery(),
    'build-complete': success,
    'client-sonarqube': skipped,
    'server-sonarqube': skipped,
    ...overrides,
  });

  it('accepts sonar skips while the SONAR_ENABLED flip is off', () => {
    expect(
      evaluateStageAggregator({
        mode: 'postbuild-analysis',
        needs: analysisNeeds(),
      })
    ).toEqual([]);
  });

  it('accepts sonar skips on fork PRs', () => {
    expect(
      evaluateStageAggregator({
        mode: 'postbuild-analysis',
        needs: analysisNeeds({
          'repo-discovery': discovery({ client: 'true', server: 'true' }),
        }),
        sonarEnabled: 'true',
        forkPr: 'true',
      })
    ).toEqual([]);
  });

  it('accepts a sonar skip when its area did not change', () => {
    expect(
      evaluateStageAggregator({
        mode: 'postbuild-analysis',
        needs: analysisNeeds({
          'repo-discovery': discovery({ client: 'true' }),
          'client-sonarqube': success,
        }),
        sonarEnabled: 'true',
      })
    ).toEqual([]);
  });

  it('rejects a sonar skip when enabled and its area changed', () => {
    expect(
      evaluateStageAggregator({
        mode: 'postbuild-analysis',
        needs: analysisNeeds({
          'repo-discovery': discovery({ server: 'true' }),
          'server-sonarqube': skipped,
        }),
        sonarEnabled: 'true',
      })
    ).toEqual(['server-sonarqube: skipped']);
  });

  it('rejects a skipped build-complete', () => {
    const problematic = evaluateStageAggregator({
      mode: 'postbuild-analysis',
      needs: analysisNeeds({
        'build-complete': skipped,
      }),
    });

    expect(problematic).toEqual(['build-complete: skipped']);
  });

  it('rejects an unknown skipped job (fail-closed)', () => {
    const problematic = evaluateStageAggregator({
      mode: 'postbuild-analysis',
      needs: {
        'repo-discovery': discovery(),
        'build-complete': success,
        'new-mystery-job': skipped,
      },
    });

    expect(problematic).toEqual(['new-mystery-job: skipped']);
  });

  it('does not inherit the postbuild-tests authorization for e2e', () => {
    const problematic = evaluateStageAggregator({
      mode: 'postbuild-analysis',
      needs: {
        'repo-discovery': discovery(),
        'build-complete': success,
        e2e: skipped,
      },
    });

    expect(problematic).toEqual(['e2e: skipped']);
  });
});

describe('stage-aggregator-verdict (ci-complete)', () => {
  const upstream = {
    'repo-discovery': success,
    'prebuild-governance-complete': success,
    'prebuild-quality-complete': success,
    'prebuild-security-complete': success,
    'prebuild-tests-complete': success,
    'build-complete': success,
    'postbuild-tests-complete': success,
    'postbuild-analysis-complete': success,
    'zombie-workflow-guard': success,
  };

  it('passes when every upstream aggregator succeeds', () => {
    expect(
      evaluateStageAggregator({ mode: 'ci-complete', needs: upstream })
    ).toEqual([]);
  });

  it('rejects any skipped upstream job', () => {
    const problematic = evaluateStageAggregator({
      mode: 'ci-complete',
      needs: { ...upstream, 'prebuild-quality-complete': skipped },
    });

    expect(problematic).toEqual(['prebuild-quality-complete: skipped']);
  });

  it('rejects failure and cancelled', () => {
    const problematic = evaluateStageAggregator({
      mode: 'ci-complete',
      needs: {
        ...upstream,
        'prebuild-tests-complete': { result: 'failure' },
        'build-complete': { result: 'cancelled' },
      },
    });

    expect(problematic).toEqual([
      'prebuild-tests-complete: failure',
      'build-complete: cancelled',
    ]);
  });
});

describe('stage-aggregator-verdict (CLI)', () => {
  it('exits 0 with authorized skips and 1 with unauthorized skips', () => {
    expect(
      runCliResult({
        mode: 'postbuild-tests',
        needs: {
          'repo-discovery': discovery(),
          'build-complete': success,
          'test-integration': skipped,
          e2e: skipped,
        },
      }).status
    ).toBe(0);

    expect(
      runCliResult({
        mode: 'postbuild-tests',
        needs: {
          'repo-discovery': discovery({ server: 'true' }),
          'build-complete': success,
          'test-integration': skipped,
        },
      }).status
    ).toBe(1);
  });

  it('prints one line per problematic job on stderr', () => {
    const { status, stderr } = runCliResult({
      mode: 'ci-complete',
      needs: {
        'prebuild-quality-complete': skipped,
        'build-complete': { result: 'failure' },
      },
    });

    expect(status).toBe(1);
    expect(stderr).toContain('build-complete: failure');
    expect(stderr).toContain('prebuild-quality-complete: skipped');
  });

  it('exits 1 on an unknown mode', () => {
    const { status, stderr } = runCliResult({
      mode: 'nope',
      needs: { 'build-complete': success },
    });

    expect(status).toBe(1);
    expect(stderr).toContain('Modo inválido');
  });

  it('exits 1 when NEEDS is not valid JSON', () => {
    const { status, stderr } = runCliResult({
      mode: 'ci-complete',
      rawNeeds: '{not-json',
    });

    expect(status).toBe(1);
    expect(stderr).toContain('NEEDS no es JSON válido');
  });
});

describe('stage-aggregator-verdict (postbuild-security)', () => {
  const securityNeeds = (overrides = {}) => ({
    'repo-discovery': discovery(),
    'build-complete': success,
    'security-functional': success,
    'schemathesis-blackbox': success,
    'zap-baseline': success,
    'image-secret-scan': success,
    'container-hardening': success,
    ...overrides,
  });

  it('passes when every security gate succeeds', () => {
    expect(
      evaluateStageAggregator({
        mode: 'postbuild-security',
        needs: securityNeeds(),
      })
    ).toEqual([]);
  });

  it('authorizes server-scoped skips when server and shared did not change', () => {
    expect(
      evaluateStageAggregator({
        mode: 'postbuild-security',
        needs: securityNeeds({
          'security-functional': skipped,
          'schemathesis-blackbox': skipped,
          'zap-baseline': skipped,
          'image-secret-scan': skipped,
          'container-hardening': skipped,
        }),
      })
    ).toEqual([]);
  });

  it('rejects a security skip when server changed', () => {
    expect(
      evaluateStageAggregator({
        mode: 'postbuild-security',
        needs: securityNeeds({
          'repo-discovery': discovery({ server: 'true' }),
          'image-secret-scan': skipped,
        }),
      })
    ).toEqual(['image-secret-scan: skipped']);
  });

  it('rejects a security skip when shared changed', () => {
    expect(
      evaluateStageAggregator({
        mode: 'postbuild-security',
        needs: securityNeeds({
          'repo-discovery': discovery({ shared: 'true' }),
          'container-hardening': skipped,
        }),
      })
    ).toEqual(['container-hardening: skipped']);
  });

  it('fails on any non-success and reports every problematic entry', () => {
    expect(
      evaluateStageAggregator({
        mode: 'postbuild-security',
        needs: securityNeeds({
          'security-functional': { result: 'failure' },
          'schemathesis-blackbox': { result: 'cancelled' },
        }),
      })
    ).toEqual([
      'security-functional: failure',
      'schemathesis-blackbox: cancelled',
    ]);
  });

  it('CLI: propagates SONAR_ENABLED and FORK_PR to the analysis verdict', () => {
    const needs = {
      'repo-discovery': discovery({ server: 'true' }),
      'build-complete': success,
      'client-sonarqube': success,
      'server-sonarqube': skipped,
    };
    const fork = runCliResult({
      mode: 'postbuild-analysis',
      needs,
      sonarEnabled: 'true',
      forkPr: 'true',
    });
    expect(fork.status).toBe(0);

    const bad = runCliResult({
      mode: 'postbuild-analysis',
      needs,
      sonarEnabled: 'true',
      forkPr: 'false',
    });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain('server-sonarqube: skipped');
  });

  it('CLI: exits 0 on success and 1 on failure', () => {
    const ok = runCliResult({
      mode: 'postbuild-security',
      needs: securityNeeds(),
    });
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain('POSTBUILD SECURITY succeeded');

    const bad = runCliResult({
      mode: 'postbuild-security',
      needs: securityNeeds({ 'image-secret-scan': { result: 'failure' } }),
    });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain('image-secret-scan: failure');
  });
});

describe('stage-aggregator-verdict (build-substage)', () => {
  const needs = (overrides = {}) => ({
    build: success,
    'frontend-determinism': success,
    'frontend-headers-smoke': success,
    image: success,
    validate: success,
    ...overrides,
  });

  it('passes when all jobs succeed', () => {
    expect(
      evaluateStageAggregator({ mode: 'build-substage', needs: needs() })
    ).toEqual([]);
  });

  it('authorizes validate skip only on pull_request (event-scoped)', () => {
    // pull_request: validate is skipped (if: github.event_name != 'pull_request')
    // → skip autorizado
    expect(
      evaluateStageAggregator({
        mode: 'build-substage',
        needs: needs({ validate: skipped }),
        event: 'pull_request',
      })
    ).toEqual([]);
    // push / merge_group: validate debe correr → skip NO autorizado
    for (const event of ['push', 'merge_group']) {
      expect(
        evaluateStageAggregator({
          mode: 'build-substage',
          needs: needs({ validate: skipped }),
          event,
        })
      ).toEqual(['validate: skipped']);
    }
  });

  it('fails on any non-success and reports every problematic entry', () => {
    expect(
      evaluateStageAggregator({
        mode: 'build-substage',
        needs: {
          build: { result: 'failure' },
          'frontend-determinism': { result: 'cancelled' },
          'frontend-headers-smoke': success,
          image: success,
          validate: success,
        },
      })
    ).toEqual(['build: failure', 'frontend-determinism: cancelled']);
  });

  it('fails closed on a missing result', () => {
    expect(
      evaluateStageAggregator({
        mode: 'build-substage',
        needs: { build: success, 'frontend-determinism': {} },
      })
    ).toEqual(['frontend-determinism: missing']);
  });

  it('CLI: exits 0 on success and 1 on failure', () => {
    const ok = runCliResult({ mode: 'build-substage', needs: needs() });
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain('BUILD SUBSTAGE succeeded');

    const bad = runCliResult({
      mode: 'build-substage',
      needs: needs({ validate: { result: 'failure' } }),
    });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain('validate: failure');
  });
});

describe('stage-aggregator-verdict (build-complete)', () => {
  const needs = (overrides = {}) => ({
    'build-substage-complete': success,
    'build-security-complete': success,
    'build-quality-complete': success,
    ...overrides,
  });

  it('passes when all sub-aggregators succeed', () => {
    expect(
      evaluateStageAggregator({ mode: 'build-complete', needs: needs() })
    ).toEqual([]);
  });

  it('does not authorize any skip (never event-scoped nor disabled)', () => {
    for (const event of ['pull_request', 'push', 'merge_group']) {
      expect(
        evaluateStageAggregator({
          mode: 'build-complete',
          needs: needs({ 'build-quality-complete': skipped }),
          event,
        })
      ).toEqual(['build-quality-complete: skipped']);
    }
  });

  it('fails on any non-success and reports every problematic entry', () => {
    expect(
      evaluateStageAggregator({
        mode: 'build-complete',
        needs: {
          'build-substage-complete': { result: 'failure' },
          'build-security-complete': { result: 'cancelled' },
          'build-quality-complete': success,
        },
      })
    ).toEqual([
      'build-substage-complete: failure',
      'build-security-complete: cancelled',
    ]);
  });

  it('fails closed on a missing result', () => {
    expect(
      evaluateStageAggregator({
        mode: 'build-complete',
        needs: {
          'build-substage-complete': success,
          'build-security-complete': {},
        },
      })
    ).toEqual(['build-security-complete: missing']);
  });

  it('CLI: exits 0 on success and 1 on failure', () => {
    const ok = runCliResult({ mode: 'build-complete', needs: needs() });
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain('BUILD COMPLETE succeeded');

    const bad = runCliResult({
      mode: 'build-complete',
      needs: needs({ 'build-quality-complete': { result: 'failure' } }),
    });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain('build-quality-complete: failure');
  });
});

describe('stage-aggregator-verdict (build-quality)', () => {
  const needs = (overrides = {}) => ({
    image: success,
    'artifact-content-validation': success,
    ...overrides,
  });

  it('passes when image and artifact-content-validation succeed', () => {
    expect(
      evaluateStageAggregator({ mode: 'build-quality', needs: needs() })
    ).toEqual([]);
  });

  it('does not authorize any skip (never event-scoped nor disabled)', () => {
    for (const event of ['pull_request', 'push', 'merge_group']) {
      expect(
        evaluateStageAggregator({
          mode: 'build-quality',
          needs: needs({ 'artifact-content-validation': skipped }),
          event,
        })
      ).toEqual(['artifact-content-validation: skipped']);
    }
  });

  it('fails on CST failure and reports every problematic entry', () => {
    expect(
      evaluateStageAggregator({
        mode: 'build-quality',
        needs: {
          image: { result: 'failure' },
          'artifact-content-validation': { result: 'cancelled' },
        },
      })
    ).toEqual(['image: failure', 'artifact-content-validation: cancelled']);
  });

  it('fails closed on a missing result', () => {
    expect(
      evaluateStageAggregator({
        mode: 'build-quality',
        needs: { image: success, 'artifact-content-validation': {} },
      })
    ).toEqual(['artifact-content-validation: missing']);
  });

  it('CLI: exits 0 on success and 1 when the CST gate fails', () => {
    const ok = runCliResult({ mode: 'build-quality', needs: needs() });
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain('BUILD QUALITY succeeded');

    const bad = runCliResult({
      mode: 'build-quality',
      needs: needs({ 'artifact-content-validation': { result: 'failure' } }),
    });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain('artifact-content-validation: failure');
  });
});

describe('stage-aggregator-verdict (build-security)', () => {
  const needs = (overrides = {}) => ({
    image: success,
    attest: success,
    trivy: success,
    'transfer-package': success,
    ...overrides,
  });

  it('passes when image and trivy succeed (push)', () => {
    expect(
      evaluateStageAggregator({
        mode: 'build-security',
        needs: needs(),
        event: 'push',
      })
    ).toEqual([]);
  });

  it('authorizes the trivy skip on pull_request (job runs push/merge_group only)', () => {
    expect(
      evaluateStageAggregator({
        mode: 'build-security',
        needs: needs({ trivy: skipped }),
        event: 'pull_request',
      })
    ).toEqual([]);
  });

  it('authorizes the attest skip on pull_request, merge_group, and workflow_dispatch (runs on push only)', () => {
    for (const event of ['pull_request', 'merge_group', 'workflow_dispatch']) {
      expect(
        evaluateStageAggregator({
          mode: 'build-security',
          needs: needs({ attest: skipped }),
          event,
        })
      ).toEqual([]);
    }
  });

  it('does not authorize the attest skip on push', () => {
    expect(
      evaluateStageAggregator({
        mode: 'build-security',
        needs: needs({ attest: skipped }),
        event: 'push',
      })
    ).toEqual(['attest: skipped']);
  });

  it('does not authorize the attest skip when the event is missing', () => {
    expect(
      evaluateStageAggregator({
        mode: 'build-security',
        needs: needs({ attest: skipped }),
      })
    ).toEqual(['attest: skipped']);
  });

  it('does not authorize the transfer-package skip on any event', () => {
    for (const event of ['push', 'pull_request', 'merge_group']) {
      expect(
        evaluateStageAggregator({
          mode: 'build-security',
          needs: needs({ 'transfer-package': skipped }),
          event,
        })
      ).toEqual(['transfer-package: skipped']);
    }
  });

  it('does not authorize the trivy skip on push or merge_group', () => {
    expect(
      evaluateStageAggregator({
        mode: 'build-security',
        needs: needs({ trivy: skipped }),
        event: 'push',
      })
    ).toEqual(['trivy: skipped']);
    expect(
      evaluateStageAggregator({
        mode: 'build-security',
        needs: needs({ trivy: skipped }),
        event: 'merge_group',
      })
    ).toEqual(['trivy: skipped']);
  });

  it('fails closed when the event is missing', () => {
    expect(
      evaluateStageAggregator({
        mode: 'build-security',
        needs: needs({ trivy: skipped }),
      })
    ).toEqual(['trivy: skipped']);
  });

  it('fails on image failure, cancellation or skip on any event', () => {
    for (const result of ['failure', 'cancelled', 'skipped']) {
      expect(
        evaluateStageAggregator({
          mode: 'build-security',
          needs: needs({ image: { result } }),
          event: 'pull_request',
        })
      ).toEqual([`image: ${result}`]);
    }
  });

  it('reports every problematic entry', () => {
    expect(
      evaluateStageAggregator({
        mode: 'build-security',
        needs: { image: { result: 'failure' }, trivy: { result: 'cancelled' } },
        event: 'push',
      })
    ).toEqual(['image: failure', 'trivy: cancelled']);
  });

  it('CLI: exits 0 on pull_request with trivy skipped', () => {
    const { status, stdout } = runCliResult({
      mode: 'build-security',
      needs: needs({ trivy: skipped }),
      event: 'pull_request',
    });

    expect(status).toBe(0);
    expect(stdout).toContain('BUILD SECURITY succeeded');
  });

  it('CLI: exits 1 on push with trivy skipped', () => {
    const { status, stderr } = runCliResult({
      mode: 'build-security',
      needs: needs({ trivy: skipped }),
      event: 'push',
    });

    expect(status).toBe(1);
    expect(stderr).toContain('trivy: skipped');
  });
});

describe('stage-aggregator-verdict (Stage 5 y ARTIFACT & SIGN)', () => {
  it('stage5-packaging: passes only when publish succeeds', () => {
    expect(
      evaluateStageAggregator({
        mode: 'stage5-packaging',
        needs: { publish: success },
        event: 'push',
      })
    ).toEqual([]);

    expect(
      evaluateStageAggregator({
        mode: 'stage5-packaging',
        needs: { publish: skipped },
        event: 'push',
      })
    ).toEqual(['publish: skipped']);
  });

  it('stage5-security: rejects any skip (none is authorized in Stage 5)', () => {
    expect(
      evaluateStageAggregator({
        mode: 'stage5-security',
        needs: {
          'digest-gate': success,
          'publish-attest': success,
          'self-check': success,
        },
        event: 'push',
      })
    ).toEqual([]);

    expect(
      evaluateStageAggregator({
        mode: 'stage5-security',
        needs: {
          'digest-gate': success,
          'publish-attest': skipped,
          'self-check': skipped,
        },
        event: 'push',
      })
    ).toEqual(['publish-attest: skipped', 'self-check: skipped']);
  });

  it('stage6-testing: rejects any skip (none is authorized in Stage 6)', () => {
    expect(
      evaluateStageAggregator({
        mode: 'stage6-testing',
        needs: {
          'deployment-smoke': success,
        },
        event: 'push',
      })
    ).toEqual([]);

    expect(
      evaluateStageAggregator({
        mode: 'stage6-testing',
        needs: {
          'deployment-smoke': skipped,
        },
        event: 'push',
      })
    ).toEqual(['deployment-smoke: skipped']);
  });

  it('stage6-security: rejects any skip (S1-owned aggregator)', () => {
    expect(
      evaluateStageAggregator({
        mode: 'stage6-security',
        needs: { 'iac-plan-scan-verify': success },
        event: 'push',
      })
    ).toEqual([]);

    expect(
      evaluateStageAggregator({
        mode: 'stage6-security',
        needs: { 'iac-plan-scan-verify': skipped },
        event: 'push',
      })
    ).toEqual(['iac-plan-scan-verify: skipped']);
  });

  it('stage6-governance: rejects any skip (G1-owned aggregator)', () => {
    expect(
      evaluateStageAggregator({
        mode: 'stage6-governance',
        needs: { 'attestation-verify': success },
        event: 'push',
      })
    ).toEqual([]);

    expect(
      evaluateStageAggregator({
        mode: 'stage6-governance',
        needs: { 'attestation-verify': skipped },
        event: 'push',
      })
    ).toEqual(['attestation-verify: skipped']);
  });

  it('artifact: is red if either sub-aggregator is not success', () => {
    expect(
      evaluateStageAggregator({
        mode: 'artifact',
        needs: {
          'stage5-packaging-complete': success,
          'stage5-security-complete': success,
        },
        event: 'push',
      })
    ).toEqual([]);

    expect(
      evaluateStageAggregator({
        mode: 'artifact',
        needs: {
          'stage5-packaging-complete': success,
          'stage5-security-complete': { result: 'failure' },
        },
        event: 'push',
      })
    ).toEqual(['stage5-security-complete: failure']);
  });

  it('does not inherit build-security authorizations (fail-closed)', () => {
    expect(
      evaluateStageAggregator({
        mode: 'artifact',
        needs: { transfer: skipped },
        event: 'pull_request',
      })
    ).toEqual(['transfer: skipped']);
  });

  it.each([
    ['stage5-packaging', 'STAGE 5 PACKAGING'],
    ['stage5-security', 'STAGE 5 SECURITY'],
    ['artifact', 'ARTIFACT & SIGN'],
    ['stage6-testing', 'STAGE 6 TESTING'],
    ['stage6-security', 'STAGE 6 SECURITY'],
    ['stage6-governance', 'STAGE 6 GOVERNANCE'],
    ['stage7-testing', 'STAGE 7 TESTING'],
    ['stage7-acceptance', 'STAGE 7 ACCEPTANCE'],
    ['stage7-security', 'STAGE 7 SECURITY'],
    ['stage7-quality', 'STAGE 7 QUALITY'],
    ['stage7-complete', 'STAGE 7 COMPLETE'],
  ])('CLI: %s exits 0 with a green needs', (mode, label) => {
    const { status, stdout } = runCliResult({
      mode,
      needs: { publish: success },
      event: 'push',
    });

    expect(status).toBe(0);
    expect(stdout).toContain(`${label} succeeded`);
  });
});

describe('stage-aggregator-verdict (Stage 7)', () => {
  it('stage7-testing: passes only when every testing job succeeds', () => {
    expect(
      evaluateStageAggregator({
        mode: 'stage7-testing',
        needs: {
          'governance-ci-budget-check': success,
          'monitoring-synthetic-probe': success,
          'testing-test-data-fixture': success,
          'testing-smoke-journeys': success,
          'testing-e2e-regression': success,
        },
        event: 'push',
      })
    ).toEqual([]);

    expect(
      evaluateStageAggregator({
        mode: 'stage7-testing',
        needs: {
          'testing-test-data-fixture': success,
          'testing-smoke-journeys': success,
          'testing-e2e-regression': skipped,
        },
        event: 'push',
      })
    ).toEqual(['testing-e2e-regression: skipped']);

    expect(
      evaluateStageAggregator({
        mode: 'stage7-testing',
        needs: {
          'testing-test-data-fixture': success,
          'testing-smoke-journeys': { result: 'failure' },
          'testing-e2e-regression': skipped,
        },
        event: 'push',
      })
    ).toEqual([
      'testing-smoke-journeys: failure',
      'testing-e2e-regression: skipped',
    ]);
  });

  it('stage7-testing: does not inherit Stage 6 skip authorizations', () => {
    expect(
      evaluateStageAggregator({
        mode: 'stage7-testing',
        needs: { 'deploy-staging': skipped },
        event: 'pull_request',
      })
    ).toEqual(['deploy-staging: skipped']);
  });

  it('stage7-acceptance: rejects any skip or failure', () => {
    expect(
      evaluateStageAggregator({
        mode: 'stage7-acceptance',
        needs: {
          'stage7-testing-complete': success,
          'governance-acceptance-record': success,
        },
        event: 'push',
      })
    ).toEqual([]);

    expect(
      evaluateStageAggregator({
        mode: 'stage7-acceptance',
        needs: {
          'stage7-testing-complete': success,
          'governance-acceptance-record': { result: 'failure' },
        },
        event: 'push',
      })
    ).toEqual(['governance-acceptance-record: failure']);
  });

  it('stage7-security: passes only when all security jobs succeed', () => {
    const green = {
      'security-dast-active-scan': success,
      'security-api-authz-ab': success,
      'security-api-rate-limit-burst': success,
    };
    expect(
      evaluateStageAggregator({
        mode: 'stage7-security',
        needs: green,
        event: 'push',
      })
    ).toEqual([]);

    expect(
      evaluateStageAggregator({
        mode: 'stage7-security',
        needs: {
          ...green,
          'security-dast-active-scan': { result: 'failure' },
        },
        event: 'push',
      })
    ).toEqual(['security-dast-active-scan: failure']);

    expect(
      evaluateStageAggregator({
        mode: 'stage7-security',
        needs: {
          ...green,
          'security-api-authz-ab': { result: 'failure' },
        },
        event: 'push',
      })
    ).toEqual(['security-api-authz-ab: failure']);

    expect(
      evaluateStageAggregator({
        mode: 'stage7-security',
        needs: {
          ...green,
          'security-api-rate-limit-burst': { result: 'failure' },
        },
        event: 'push',
      })
    ).toEqual(['security-api-rate-limit-burst: failure']);

    expect(
      evaluateStageAggregator({
        mode: 'stage7-security',
        needs: { ...green, 'security-api-authz-ab': skipped },
        event: 'pull_request',
      })
    ).toEqual(['security-api-authz-ab: skipped']);
  });

  it('stage7-quality: passes only when the a11y audit succeeds (no skips)', () => {
    expect(
      evaluateStageAggregator({
        mode: 'stage7-quality',
        needs: { 'quality-a11y-audit': success },
        event: 'push',
      })
    ).toEqual([]);

    expect(
      evaluateStageAggregator({
        mode: 'stage7-quality',
        needs: { 'quality-a11y-audit': { result: 'failure' } },
        event: 'push',
      })
    ).toEqual(['quality-a11y-audit: failure']);

    expect(
      evaluateStageAggregator({
        mode: 'stage7-quality',
        needs: { 'quality-a11y-audit': skipped },
        event: 'push',
      })
    ).toEqual(['quality-a11y-audit: skipped']);
  });

  it('stage7-complete: fails closed if any stage 7 aggregator fails', () => {
    expect(
      evaluateStageAggregator({
        mode: 'stage7-complete',
        needs: {
          'stage7-testing-complete': success,
          'stage7-acceptance-complete': success,
          'stage7-security-complete': success,
          'stage7-quality-complete': success,
        },
        event: 'push',
      })
    ).toEqual([]);

    expect(
      evaluateStageAggregator({
        mode: 'stage7-complete',
        needs: {
          'stage7-testing-complete': skipped,
          'stage7-acceptance-complete': success,
          'stage7-security-complete': success,
          'stage7-quality-complete': success,
        },
        event: 'push',
      })
    ).toEqual(['stage7-testing-complete: skipped']);

    expect(
      evaluateStageAggregator({
        mode: 'stage7-complete',
        needs: {
          'stage7-testing-complete': success,
          'stage7-acceptance-complete': success,
          'stage7-security-complete': { result: 'failure' },
          'stage7-quality-complete': success,
        },
        event: 'push',
      })
    ).toEqual(['stage7-security-complete: failure']);

    expect(
      evaluateStageAggregator({
        mode: 'stage7-complete',
        needs: {
          'stage7-testing-complete': success,
          'stage7-acceptance-complete': success,
          'stage7-security-complete': success,
          'stage7-quality-complete': { result: 'failure' },
        },
        event: 'push',
      })
    ).toEqual(['stage7-quality-complete: failure']);
  });
});

describe('stage-aggregator-verdict (Stage 9)', () => {
  const modes = [
    'stage9-testing',
    'stage9-performance',
    'stage9-governance',
    'stage9-security',
    'stage9-complete',
  ];

  for (const mode of modes) {
    it(`${mode}: passes when all jobs succeed`, () => {
      expect(
        evaluateStageAggregator({
          mode,
          needs: { 'gate-a': success, 'gate-b': success },
          event: 'push',
        })
      ).toEqual([]);
    });

    it(`${mode}: fails when a job fails`, () => {
      expect(
        evaluateStageAggregator({
          mode,
          needs: { 'gate-a': success, 'gate-b': { result: 'failure' } },
          event: 'push',
        })
      ).toEqual(['gate-b: failure']);
    });

    it(`${mode}: fails when a job is cancelled`, () => {
      expect(
        evaluateStageAggregator({
          mode,
          needs: { 'gate-a': success, 'gate-b': { result: 'cancelled' } },
          event: 'push',
        })
      ).toEqual(['gate-b: cancelled']);
    });

    it(`${mode}: fails when a job is skipped (no skip authorized)`, () => {
      expect(
        evaluateStageAggregator({
          mode,
          needs: { 'gate-a': success, 'gate-b': skipped },
          event: 'push',
        })
      ).toEqual(['gate-b: skipped']);
    });
  }
});

describe('stage-aggregator-verdict (Stage 9 topology en deploy.yml)', () => {
  const deploySource = readFileSync(
    new URL('../../.github/workflows/deploy.yml', import.meta.url),
    'utf8'
  );
  const deploy = parse(deploySource);
  const aggregatorModes = [
    ['stage9-testing', 'stage9-testing'],
    ['stage9-performance', 'stage9-performance'],
    ['stage9-governance', 'stage9-governance'],
    ['stage9-security', 'stage9-security'],
    ['stage9-complete', 'stage9-complete'],
  ];

  it('defines the five aggregator jobs in a STAGE 9 AGGREGATORS region with always(), timeout 5 and the verdict step', () => {
    expect(deploySource).toContain('STAGE 9 AGGREGATORS');
    for (const [jobId, mode] of aggregatorModes) {
      const job = deploy.jobs[jobId];
      expect(job, jobId).toBeTruthy();
      expect(String(job.if)).toContain('always()');
      expect(job['timeout-minutes']).toBe(5);
      const verdictStep = job.steps.find((step) =>
        String(step.run ?? '').includes(`stage-aggregator-verdict.mjs ${mode}`)
      );
      expect(verdictStep, jobId).toBeTruthy();
    }
  });

  it('wires stage9-complete to the four sub-aggregators and stage9-testing to the UAT gate', () => {
    expect(deploy.jobs['stage9-testing'].needs).toEqual([
      'cd-stage9-acceptance-verification',
    ]);
    expect(deploy.jobs['stage9-governance'].needs).toEqual([
      'cd-stage9-evidence-archive',
      'cd-stage9-governance-gate',
    ]);
    expect(deploy.jobs['stage9-security'].needs).toEqual([
      'cd-stage9-policy-waf-ingress',
      'cd-stage9-security-gate',
      'cd-stage9-pentest-verification',
    ]);
    expect(deploy.jobs['stage9-performance'].needs).toEqual([
      'cd-stage9-performance-verification',
    ]);
    expect(deploy.jobs['stage9-complete'].needs).toEqual([
      'stage9-testing',
      'stage9-performance',
      'stage9-governance',
      'stage9-security',
    ]);
  });

  it('engages stage9-complete into deploy-production.needs without a cycle', () => {
    expect(deploy.jobs['deploy-production'].needs).toContain('stage9-complete');
    const visited = new Set();
    const stack = ['stage9-complete'];
    while (stack.length > 0) {
      const current = stack.pop();
      expect(current).not.toBe('deploy-production');
      if (visited.has(current)) continue;
      visited.add(current);
      const deps = deploy.jobs[current]?.needs ?? [];
      for (const dep of Array.isArray(deps) ? deps : [deps]) {
        stack.push(dep);
      }
    }
  });

  it('stage9-testing aggregates the acceptance gate and blocks on failure', () => {
    expect(
      evaluateStageAggregator({
        mode: 'stage9-testing',
        needs: { 'cd-stage9-acceptance-verification': success },
        event: 'push',
      })
    ).toEqual([]);
    expect(
      evaluateStageAggregator({
        mode: 'stage9-testing',
        needs: { 'cd-stage9-acceptance-verification': { result: 'failure' } },
        event: 'push',
      })
    ).toEqual(['cd-stage9-acceptance-verification: failure']);
  });

  it('stage9-complete blocks when any sub-aggregator fails', () => {
    const base = {
      'stage9-testing': success,
      'stage9-performance': success,
      'stage9-governance': success,
      'stage9-security': success,
    };
    expect(
      evaluateStageAggregator({
        mode: 'stage9-complete',
        needs: base,
        event: 'push',
      })
    ).toEqual([]);
    for (const key of Object.keys(base)) {
      expect(
        evaluateStageAggregator({
          mode: 'stage9-complete',
          needs: { ...base, [key]: { result: 'failure' } },
          event: 'push',
        })
      ).toEqual([`${key}: failure`]);
    }
  });

  it('CLI mode stage9-testing exits 0 with a valid needs payload', () => {
    const result = runCliResult({
      mode: 'stage9-testing',
      needs: { 'cd-stage9-acceptance-verification': success },
      event: 'push',
    });
    expect(result.status).toBe(0);
  });
});

describe('stage-aggregator-verdict (Stage 10 DEPLOY)', () => {
  const modes = [
    'stage10-deploy-preconditions',
    'stage10-deploy-iac',
    'stage10-deploy-db',
    'stage10-deploy-strategy',
    'stage10-deploy-analysis',
    'stage10-deploy-cdn',
    'stage10-deploy-testing',
    'stage10-deploy-governance',
  ];

  it('defines the 8 stage10-deploy-* modes and their 13 member jobs', () => {
    expect(Object.keys(STAGE10_TOPOLOGY)).toEqual(modes);
    const members = Object.values(STAGE10_TOPOLOGY).flat();
    expect(members).toHaveLength(13);
    expect(new Set(members).size).toBe(13);
    expect(members).toEqual(
      expect.arrayContaining([
        'cd-stage10-deploy-preconditions',
        'cd-stage10-iac-apply',
        'cd-stage10-db-expand',
        'cd-stage10-canary-strategy',
        'cd-stage10-traffic-router',
        'cd-stage10-canary-analysis-rollback',
        'cd-stage10-roll-forward-hotfix',
        'cd-stage10-roll-forward-policy-check',
        'cd-stage10-cdn-invalidation',
        'testing-production-smoke',
        'cd-stage10-deployment-event-record',
        'cd-stage10-immutable-release',
        'cd-stage10-dora-capture',
      ])
    );
  });

  for (const mode of modes) {
    it(`${mode}: passes when all jobs succeed (including registered N/A via exit 0)`, () => {
      expect(
        evaluateStageAggregator({
          mode,
          needs: { 'gate-a': success, 'gate-b': success },
          event: 'push',
        })
      ).toEqual([]);
    });

    it(`${mode}: fails when a job fails`, () => {
      expect(
        evaluateStageAggregator({
          mode,
          needs: { 'gate-a': success, 'gate-b': { result: 'failure' } },
          event: 'push',
        })
      ).toEqual(['gate-b: failure']);
    });

    it(`${mode}: fails when a job is cancelled`, () => {
      expect(
        evaluateStageAggregator({
          mode,
          needs: { 'gate-a': success, 'gate-b': { result: 'cancelled' } },
          event: 'push',
        })
      ).toEqual(['gate-b: cancelled']);
    });

    it(`${mode}: fails when a job is skipped (no skip authorized)`, () => {
      expect(
        evaluateStageAggregator({
          mode,
          needs: { 'gate-a': success, 'gate-b': skipped },
          event: 'push',
        })
      ).toEqual(['gate-b: skipped']);
    });
  }

  it('CLI mode stage10-deploy-db exits 0 with a valid needs payload', () => {
    const result = runCliResult({
      mode: 'stage10-deploy-db',
      needs: { 'cd-stage10-db-expand': success },
      event: 'push',
    });
    expect(result.status).toBe(0);
  });
});

describe('stage-aggregator-verdict (Stage 10 topology en deploy.yml)', () => {
  const deploySource = readFileSync(
    new URL('../../.github/workflows/deploy.yml', import.meta.url),
    'utf8'
  );
  const deploy = parse(deploySource);
  const modes = Object.keys(STAGE10_TOPOLOGY);

  it('defines the 8 aggregator jobs in a STAGE 10 DEPLOY AGGREGATORS region with always(), timeout 5 and the verdict step', () => {
    expect(deploySource).toContain('STAGE 10 DEPLOY AGGREGATORS');
    for (const mode of modes) {
      const job = deploy.jobs[mode];
      expect(job, mode).toBeTruthy();
      expect(String(job.if)).toContain('always()');
      expect(job['timeout-minutes']).toBe(5);
      const verdictStep = job.steps.find((step) =>
        String(step.run ?? '').includes(`stage-aggregator-verdict.mjs ${mode}`)
      );
      expect(verdictStep, mode).toBeTruthy();
    }
  });

  it('maps all 13 stage10 member jobs to exactly one mode and wires each aggregator needs', () => {
    for (const [mode, members] of Object.entries(STAGE10_TOPOLOGY)) {
      expect(deploy.jobs[mode].needs).toEqual(members);
      for (const member of members) {
        expect(deploy.jobs[member], member).toBeTruthy();
      }
    }
    expect(validateStage10Topology({ jobs: deploy.jobs })).toEqual([]);
  });

  it('engages deploy-production.needs to the aggregators only, without a cycle', () => {
    const rootNeeds = deploy.jobs['deploy-production'].needs;
    for (const mode of modes) {
      expect(rootNeeds).toContain(mode);
    }
    for (const member of Object.values(STAGE10_TOPOLOGY).flat()) {
      expect(rootNeeds).not.toContain(member);
    }
    expect(validateStage10Topology({ jobs: deploy.jobs })).toEqual([]);
  });

  it('fails the topology check when an unmapped stage10 job exists', () => {
    const jobs = {
      ...deploy.jobs,
      'cd-stage10-unmapped': { needs: [] },
    };
    const errors = validateStage10Topology({ jobs });
    expect(errors.join(' ')).toContain('sin modo mapeado');
    expect(errors.join(' ')).toContain('cd-stage10-unmapped');
  });

  it('fails the topology check when a member job is missing', () => {
    const jobs = { ...deploy.jobs };
    delete jobs['testing-production-smoke'];
    const errors = validateStage10Topology({ jobs });
    expect(errors.join(' ')).toContain('testing-production-smoke');
  });

  it('fails the topology check on an aggregator needs mismatch', () => {
    const jobs = {
      ...deploy.jobs,
      'stage10-deploy-cdn': {
        ...deploy.jobs['stage10-deploy-cdn'],
        needs: ['cd-stage10-canary-analysis-rollback'],
      },
    };
    const errors = validateStage10Topology({ jobs });
    expect(errors.join(' ')).toContain('stage10-deploy-cdn: needs');
  });

  it('fails the topology check on a cycle back to deploy-production', () => {
    const jobs = {
      ...deploy.jobs,
      'cd-stage10-dora-capture': {
        ...deploy.jobs['cd-stage10-dora-capture'],
        needs: ['deploy-production'],
      },
    };
    const errors = validateStage10Topology({ jobs });
    expect(errors.join(' ')).toContain('ciclo detectado');
  });

  it('aggregates per-mode members and blocks on a member failure', () => {
    expect(
      evaluateStageAggregator({
        mode: 'stage10-deploy-strategy',
        needs: {
          'cd-stage10-canary-strategy': success,
          'cd-stage10-traffic-router': { result: 'failure' },
        },
        event: 'push',
      })
    ).toEqual(['cd-stage10-traffic-router: failure']);
    expect(
      evaluateStageAggregator({
        mode: 'stage10-deploy-governance',
        needs: {
          'cd-stage10-deployment-event-record': success,
          'cd-stage10-immutable-release': success,
          'cd-stage10-dora-capture': skipped,
        },
        event: 'push',
      })
    ).toEqual(['cd-stage10-dora-capture: skipped']);
  });
});

describe('stage-aggregator-verdict (Stage 11 MONITORING)', () => {
  const modes = ['stage11-monitoring', 'stage11-complete'];

  it('defines the 2 stage11 modes and their members', () => {
    expect(Object.keys(STAGE11_TOPOLOGY)).toEqual(modes);
    expect(STAGE11_TOPOLOGY['stage11-monitoring']).toHaveLength(6);
    expect(STAGE11_TOPOLOGY['stage11-complete']).toEqual([
      'stage11-monitoring',
    ]);
  });

  for (const mode of modes) {
    it(`${mode}: fails when a job is skipped (no skip authorized)`, () => {
      expect(
        evaluateStageAggregator({
          mode,
          needs: { x: skipped },
          event: 'push',
        })
      ).toEqual(['x: skipped']);
    });
  }

  it('stage11-monitoring: authorizes BTF_AVAILABLE skip for runtime-security-falco', () => {
    expect(
      evaluateStageAggregator({
        mode: 'stage11-monitoring',
        needs: { 'cd-stage11-runtime-security-falco': skipped },
        event: 'push',
        btfAvailable: 'false',
      })
    ).toEqual([]);
    expect(
      evaluateStageAggregator({
        mode: 'stage11-monitoring',
        needs: { 'cd-stage11-runtime-security-falco': skipped },
        event: 'push',
        btfAvailable: 'true',
      })
    ).toEqual(['cd-stage11-runtime-security-falco: skipped']);
  });

  it('stage11-monitoring: authorizes FRONTEND_ENABLED skip for rum-core-web-vitals', () => {
    expect(
      evaluateStageAggregator({
        mode: 'stage11-monitoring',
        needs: { 'cd-stage11-rum-core-web-vitals': skipped },
        event: 'push',
        frontendEnabled: 'false',
      })
    ).toEqual([]);
    expect(
      evaluateStageAggregator({
        mode: 'stage11-monitoring',
        needs: { 'cd-stage11-rum-core-web-vitals': skipped },
        event: 'push',
        frontendEnabled: 'true',
      })
    ).toEqual(['cd-stage11-rum-core-web-vitals: skipped']);
  });

  it('stage11-monitoring: authorizes AWS_ROLE_ARN skip for aws-gated jobs', () => {
    for (const job of [
      'cd-stage11-auto-remediation-ecs',
      'cd-stage11-incident-response-alerting',
    ]) {
      expect(
        evaluateStageAggregator({
          mode: 'stage11-monitoring',
          needs: { [job]: skipped },
          event: 'push',
          awsAvailable: '',
        })
      ).toEqual([]);
      expect(
        evaluateStageAggregator({
          mode: 'stage11-monitoring',
          needs: { [job]: skipped },
          event: 'push',
          awsAvailable: 'true',
        })
      ).toEqual([job + ': skipped']);
    }
  });
});

describe('stage-aggregator-verdict (Stage 11 topology)', () => {
  const baseJobs = () => {
    const jobs = { 'deploy-production': { needs: ['stage11-complete'] } };
    for (const [mode, members] of Object.entries(STAGE11_TOPOLOGY)) {
      jobs[mode] = { needs: members };
      for (const m of members) {
        if (!jobs[m]) jobs[m] = { needs: [] };
      }
    }
    return jobs;
  };

  it('happy path validates real-like shape', () => {
    expect(validateStage11Topology({ jobs: baseJobs() })).toEqual([]);
  });

  it('fails when a member job is missing', () => {
    const jobs = baseJobs();
    delete jobs['cd-stage11-slo-error-budget'];
    expect(validateStage11Topology({ jobs }).join(' ')).toContain(
      'member job inexistente'
    );
  });

  it('fails when a cd-stage11-* job is unmapped', () => {
    const jobs = baseJobs();
    jobs['cd-stage11-new-job'] = { needs: [] };
    expect(validateStage11Topology({ jobs }).join(' ')).toContain(
      'job Stage 11 sin modo mapeado'
    );
  });

  it('fails when aggregator needs mismatch', () => {
    const jobs = baseJobs();
    jobs['stage11-monitoring'].needs = ['cd-stage11-observability-stack'];
    expect(validateStage11Topology({ jobs }).join(' ')).toContain('needs');
  });

  it('fails when deploy-production missing root aggregator', () => {
    const jobs = baseJobs();
    jobs['deploy-production'].needs = [];
    expect(validateStage11Topology({ jobs }).join(' ')).toContain(
      'deploy-production.needs sin agregador raiz stage11-complete'
    );
  });

  it('fails when deploy-production wires sub-aggregator directly', () => {
    const jobs = baseJobs();
    jobs['deploy-production'].needs = [
      'stage11-monitoring',
      'stage11-complete',
    ];
    expect(validateStage11Topology({ jobs }).join(' ')).toContain(
      'sub-agregador stage11-monitoring'
    );
  });

  it('fails when deploy-production wires an individual member', () => {
    const jobs = baseJobs();
    jobs['deploy-production'].needs = [
      'stage11-complete',
      'cd-stage11-slo-error-budget',
    ];
    expect(validateStage11Topology({ jobs }).join(' ')).toContain(
      'engancha job individual'
    );
  });
});
