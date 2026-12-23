import { describe, expect, it } from 'vitest';
import {
  ALERT_CHANNELS,
  classifyMutationAlert,
  computeMutationScore,
  computeScoreDefinition,
  evaluateMutationBaseline,
  loadOwnerMap,
  renderMutationSummary,
  triageSurvivors,
} from './mutation-baseline.mjs';

function mutant(status, overrides = {}) {
  return {
    id: overrides.id ?? 0,
    mutatorName: overrides.mutatorName ?? 'ConditionalExpression',
    status,
    location: {
      start: { line: overrides.line ?? 10, column: overrides.column ?? 4 },
      end: { line: overrides.line ?? 10, column: 20 },
    },
  };
}

describe('computeMutationScore', () => {
  it('counts killed/timeout as detected and survived/noCoverage as undetected', () => {
    const result = computeMutationScore({
      files: {
        'apps/server/src/modules/auth/service.ts': {
          mutants: [
            mutant('Killed', { id: 0, line: 10 }),
            mutant('Timeout', { id: 1, line: 12 }),
            mutant('Survived', { id: 2, line: 14 }),
            mutant('NoCoverage', { id: 3, line: 16 }),
            mutant('Ignored', { id: 4 }),
            mutant('CompileError', { id: 5, line: 20 }),
          ],
        },
      },
    });

    expect(result.score).toBe(50);
    expect(result.detected).toBe(2);
    expect(result.undetected).toBe(2);
    expect(result.survivors.map((s) => s.id)).toEqual([2, 3]);
    expect(result.errored.map((s) => s.id)).toEqual([5]);
  });

  it('names surviving mutants by file, location and operator', () => {
    const result = computeMutationScore({
      files: {
        'apps/server/src/modules/stock/service.ts': {
          mutants: [
            mutant('Survived', {
              id: 7,
              line: 42,
              column: 9,
              mutatorName: 'EqualityOperator',
            }),
          ],
        },
      },
    });

    expect(result.survivors[0]).toMatchObject({
      id: 7,
      file: 'apps/server/src/modules/stock/service.ts',
      line: 42,
      column: 9,
      mutatorName: 'EqualityOperator',
    });
    const summary = renderMutationSummary({
      verdict: 'regress',
      reason: 'below baseline',
      result,
      baseline: { score: 70 },
      proposed: null,
    });
    expect(summary).toContain(
      'apps/server/src/modules/stock/service.ts | 42:9 | EqualityOperator'
    );
  });

  it('returns a null score when no mutants were evaluated', () => {
    expect(computeMutationScore({ files: {} }).score).toBeNull();
  });
});

describe('evaluateMutationBaseline lifecycle', () => {
  it('records when the baseline file is missing', () => {
    expect(
      evaluateMutationBaseline({ baseline: null, score: 40 })
    ).toMatchObject({ verdict: 'record' });
  });

  it('records when the versioned baseline is explicitly unrecorded', () => {
    expect(
      evaluateMutationBaseline({
        baseline: { version: 1, status: 'unrecorded', score: null },
        score: 40,
      })
    ).toMatchObject({ verdict: 'record' });
  });

  it('fails distinctly when the baseline is corrupt', () => {
    expect(
      evaluateMutationBaseline({
        baseline: { version: 1, status: 'recorded', score: 'high' },
        score: 40,
      })
    ).toMatchObject({ verdict: 'corrupt' });
  });

  it('passes when the score does not regress beyond tolerance', () => {
    expect(
      evaluateMutationBaseline({
        baseline: { version: 1, status: 'recorded', score: 60 },
        score: 59.7,
        tolerance: 0.5,
      })
    ).toMatchObject({ verdict: 'pass' });
  });

  it('fails on regression against the recorded baseline', () => {
    expect(
      evaluateMutationBaseline({
        baseline: { version: 1, status: 'recorded', score: 60 },
        score: 58,
        tolerance: 0.5,
      })
    ).toMatchObject({ verdict: 'regress' });
  });

  it('proposes a raise when the score improves', () => {
    expect(
      evaluateMutationBaseline({
        baseline: { version: 1, status: 'recorded', score: 60 },
        score: 66,
      })
    ).toMatchObject({ verdict: 'pass-raise' });
  });

  it('does not treat an empty report as a regression', () => {
    expect(
      evaluateMutationBaseline({
        baseline: { version: 1, status: 'recorded', score: 60 },
        score: null,
      })
    ).toMatchObject({ verdict: 'no-mutants' });
  });
});

describe('score definition re-record lifecycle', () => {
  const baseConfig = {
    coverageAnalysis: 'off',
    thresholds: { high: 80, low: 60, break: null },
    mutate: ['apps/server/src/a.ts'],
    mutator: { excludedMutations: ['StringLiteral'] },
    testRunner: 'vitest',
    vitest: {
      configFile: 'apps/server/vitest.mutation.config.ts',
      related: false,
    },
  };

  it('hashes the score definition deterministically', () => {
    const first = computeScoreDefinition({ config: baseConfig });
    const second = computeScoreDefinition({
      config: { ...baseConfig, mutate: [...baseConfig.mutate] },
    });
    expect(first.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(second.hash).toBe(first.hash);
  });

  it('changes the hash when thresholds/coverageAnalysis/mutators/scope change', () => {
    const base = computeScoreDefinition({ config: baseConfig });
    expect(
      computeScoreDefinition({
        config: {
          ...baseConfig,
          thresholds: { high: 85, low: 60, break: null },
        },
      }).hash
    ).not.toBe(base.hash);
    expect(
      computeScoreDefinition({
        config: { ...baseConfig, coverageAnalysis: 'perTest' },
      }).hash
    ).not.toBe(base.hash);
    expect(
      computeScoreDefinition({
        config: {
          ...baseConfig,
          mutator: { excludedMutations: ['StringLiteral', 'ObjectLiteral'] },
        },
      }).hash
    ).not.toBe(base.hash);
    expect(
      computeScoreDefinition({
        config: { ...baseConfig, mutate: ['apps/server/src/b.ts'] },
      }).hash
    ).not.toBe(base.hash);
  });

  it('fails with re-record when a recorded baseline has a different definition hash', () => {
    const current = computeScoreDefinition({ config: baseConfig });
    expect(
      evaluateMutationBaseline({
        baseline: {
          version: 1,
          status: 'recorded',
          score: 60,
          scoreDefinition: { hash: 'deadbeef' },
        },
        score: 60,
        scoreDefinition: current,
      })
    ).toMatchObject({ verdict: 're-record' });
  });

  it('passes when the definition hash matches and keeps legacy baselines valid', () => {
    const current = computeScoreDefinition({ config: baseConfig });
    expect(
      evaluateMutationBaseline({
        baseline: {
          version: 1,
          status: 'recorded',
          score: 60,
          scoreDefinition: { hash: current.hash },
        },
        score: 60,
        scoreDefinition: current,
      })
    ).toMatchObject({ verdict: 'pass' });
    expect(
      evaluateMutationBaseline({
        baseline: { version: 1, status: 'recorded', score: 60 },
        score: 60,
        scoreDefinition: current,
      })
    ).toMatchObject({ verdict: 'pass' });
  });
});

describe('alerting and owner triage', () => {
  it('classifies score-drop, tool-failure and re-record to distinct channels', () => {
    const drop = classifyMutationAlert('regress');
    const tool = classifyMutationAlert('tool-failure');
    const corrupt = classifyMutationAlert('corrupt');
    const rerecord = classifyMutationAlert('re-record');
    const pass = classifyMutationAlert('pass');
    expect(drop.channel).toBe(ALERT_CHANNELS['score-drop'].channel);
    expect(tool.channel).toBe(ALERT_CHANNELS['tool-failure'].channel);
    expect(corrupt.channel).toBe(tool.channel);
    expect(rerecord.channel).toBe(ALERT_CHANNELS['baseline-rerecord'].channel);
    expect(new Set([drop.channel, tool.channel, rerecord.channel]).size).toBe(
      3
    );
    expect(pass.channel).toBe('none');
  });

  it('assigns the critical-path owner to survivors and falls back otherwise', () => {
    const ownerMap = new Map([
      ['apps/server/src/modules/auth/service.ts', 'backend-team'],
    ]);
    const triaged = triageSurvivors(
      [
        { id: 1, file: 'apps/server/src/modules/auth/service.ts' },
        { id: 2, file: 'apps/server/src/other.ts' },
      ],
      ownerMap,
      'fallback-team'
    );
    expect(triaged[0].owner).toBe('backend-team');
    expect(triaged[1].owner).toBe('fallback-team');
  });

  it('loads owners from the real critical-path inventory and renders owner triage', () => {
    const ownerMap = loadOwnerMap();
    expect(ownerMap.size).toBeGreaterThan(0);
    const result = computeMutationScore({
      files: {
        'apps/server/src/modules/auth/service.ts': {
          mutants: [mutant('Survived', { id: 1, line: 5, column: 2 })],
        },
      },
    });
    const triage = triageSurvivors(result.survivors, ownerMap);
    expect(triage[0].owner).toContain('backend-team');
    const summary = renderMutationSummary({
      verdict: 'regress',
      reason: 'below baseline',
      result,
      baseline: { score: 80 },
      proposed: null,
      triage,
    });
    expect(summary).toContain('| Owner | Surviving mutants | Files |');
    expect(summary).toContain(triage[0].owner);
  });
});
