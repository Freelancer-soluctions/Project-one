import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { evaluateStageAggregator } from './stage-aggregator-verdict.mjs';

const SCRIPT = fileURLToPath(
  new URL('./stage-aggregator-verdict.mjs', import.meta.url)
);

/** Ejecuta el CLI con un modo, un `needs` y (opcional) un evento dados. */
function runCli({ mode, needs, rawNeeds, event }) {
  return execFileSync(process.execPath, [SCRIPT, mode], {
    env: {
      ...process.env,
      NEEDS: rawNeeds ?? JSON.stringify(needs ?? {}),
      ...(event === undefined ? {} : { EVENT_NAME: event }),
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

function discovery({ server = 'false', shared = 'false' } = {}) {
  return { result: 'success', outputs: { server, shared } };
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
  it('accepts skips of the four disabled analysis jobs', () => {
    const problematic = evaluateStageAggregator({
      mode: 'postbuild-analysis',
      needs: {
        'repo-discovery': discovery(),
        'build-complete': success,
        'client-sonarqube': skipped,
        'server-sonarqube': skipped,
        'client-depcheck': skipped,
        'server-depcheck': skipped,
      },
    });

    expect(problematic).toEqual([]);
  });

  it('rejects a skipped build-complete', () => {
    const problematic = evaluateStageAggregator({
      mode: 'postbuild-analysis',
      needs: {
        'repo-discovery': discovery(),
        'build-complete': skipped,
        'client-sonarqube': skipped,
        'server-sonarqube': skipped,
        'client-depcheck': skipped,
        'server-depcheck': skipped,
      },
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
