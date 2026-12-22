import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  ATTESTATION_KIND,
  DEFAULT_OUT_PATH,
  REPORT_KIND,
  evaluateDrill,
  validateConfig,
  verifyDrillSetup,
} from './kill-switch-drill.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CLI = path.join(ROOT, 'scripts', 'ci', 'kill-switch-drill.mjs');
const CONFIG = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'config', 'kill-switch-drill.json'), 'utf8')
);
const DRILL_WORKFLOW_TEXT = fs.readFileSync(
  path.join(ROOT, '.github', 'workflows', 'kill-switch-drill.yml'),
  'utf8'
);
const GAME_DAY_WORKFLOW_TEXT = fs.readFileSync(
  path.join(ROOT, '.github', 'workflows', 'kill-switch-game-day.yml'),
  'utf8'
);
const DRILL_WORKFLOW = parse(DRILL_WORKFLOW_TEXT);
const GAME_DAY_WORKFLOW = parse(GAME_DAY_WORKFLOW_TEXT);
const NOW = new Date('2026-12-20T12:00:00Z');

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs)
    fs.rmSync(dir, { recursive: true, force: true });
});

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-drill-'));
  createdDirs.push(dir);
  return dir;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function drillFixture(overrides = {}) {
  return {
    drillId: 'kill-switch-drill-1',
    mode: 'staging-drill',
    environment: 'staging',
    flag: 'FEATURE_CHECKOUT',
    provider: 'launchdarkly',
    startedAt: '2026-12-20T10:00:00Z',
    flippedOffAt: '2026-12-20T10:00:05Z',
    offVerifiedAt: '2026-12-20T10:00:40Z',
    sideEffectsVerifiedAt: '2026-12-20T10:00:50Z',
    loggedAt: '2026-12-20T10:00:52Z',
    flippedBackAt: '2026-12-20T10:01:00Z',
    completedAt: '2026-12-20T10:01:05Z',
    sideEffects: { checked: true, healthy: true },
    logEntry: {
      audit: true,
      reason: 'kill-switch drill kill-switch-drill-1',
    },
    ...overrides,
  };
}

function gameDayFixture(overrides = {}) {
  return drillFixture({
    drillId: 'kill-switch-game-day-1',
    mode: 'game-day',
    environment: 'production',
    lowRiskConfirmed: true,
    stopCondition: 'Restaurar el flag ON si /health devuelve != 200',
    stopConditionRespected: true,
    approval: { environment: 'production', reviewersRequired: true },
    ...overrides,
  });
}

describe('configuration (tasks 1.1, 1.4)', () => {
  it('declares monthly staging schedule and quarterly production game day by dispatch with environment approval', () => {
    expect(validateConfig(CONFIG)).toEqual([]);
    expect(CONFIG.verdict).toBe('ADVISORY');
    expect(CONFIG.adr.cadence).toMatch(/ADR-001/);
    expect(CONFIG.adr.attestation).toMatch(/ADR-002/);
    expect(CONFIG.cadence.staging).toMatchObject({
      mode: 'schedule',
      frequency: 'monthly',
      cron: '0 3 1 * *',
    });
    expect(CONFIG.cadence.production).toMatchObject({
      mode: 'workflow_dispatch',
      frequency: 'quarterly',
      environment: 'production',
      environmentApproval: true,
      scheduled: false,
    });
    expect(CONFIG.drill.steps).toEqual([
      'flip',
      'time',
      'verify-off',
      'verify-no-side-effects',
      'log',
      'flip-back',
      'time',
    ]);
    expect(CONFIG.gameDay).toMatchObject({
      environment: 'production',
      cadence: 'quarterly',
      lowRiskFeatureOnly: true,
      requiresStopCondition: true,
    });
    expect(CONFIG.attestation.retentionDays).toBeGreaterThanOrEqual(90);
  });

  it('rejects invalid cadence, steps, limits, game day, artifacts and verdict', () => {
    for (const [mutate, expected] of [
      [(c) => (c.change = 'other'), /change/],
      [(c) => (c.verdict = 'BLOCKING'), /ADVISORY/],
      [(c) => (c.adr.cadence = ''), /ADR-001/],
      [(c) => (c.adr.attestation = ''), /ADR-002/],
      [(c) => (c.cadence.staging.frequency = 'weekly'), /monthly/],
      [(c) => (c.cadence.staging.cron = '0 3 * * *'), /monthly cron/],
      [(c) => (c.cadence.production.mode = 'schedule'), /workflow_dispatch/],
      [
        (c) => (c.cadence.production.environmentApproval = false),
        /environmentApproval/,
      ],
      [(c) => (c.cadence.production.scheduled = true), /scheduled/],
      [(c) => (c.drill.steps = ['flip', 'flip-back']), /drill\.steps/],
      [(c) => (c.drill.maxTimeToOffSeconds = 0), /maxTimeToOffSeconds/],
      [(c) => (c.drill.maxRestoreSeconds = -1), /maxRestoreSeconds/],
      [(c) => (c.drill.environments = ['staging']), /production/],
      [(c) => (c.gameDay.lowRiskFeatureOnly = false), /lowRiskFeatureOnly/],
      [
        (c) => (c.gameDay.requiresStopCondition = false),
        /requiresStopCondition/,
      ],
      [(c) => (c.gameDay.stopConditionExample = ''), /stopConditionExample/],
      [(c) => (c.attestation.retentionDays = 7), /retentionDays/],
      [(c) => (c.attestation.artifactPrefix = ''), /artifactPrefix/],
      [(c) => (c.workflows.drill = ''), /workflows\.drill/],
      [(c) => (c.workflows.gameDay = ''), /workflows\.gameDay/],
      [(c) => (c.provider.selected = 'other'), /provider\.selected/],
      [(c) => (c.provider.fallback = ''), /provider\.fallback/],
      [(c) => (c.nonGoals = []), /nonGoals/],
    ]) {
      const bad = clone(CONFIG);
      mutate(bad);
      expect(validateConfig(bad).join(' ')).toMatch(expected);
    }
    expect(validateConfig(null).join(' ')).toMatch(/object/);
  });
});

describe('staging drill evaluation (task 1.2)', () => {
  it('passes a drill with flip, timing, verified off, side effects, log and flip back', () => {
    const result = evaluateDrill({
      drill: drillFixture(),
      config: CONFIG,
      now: NOW,
    });
    expect(result.kind).toBe(ATTESTATION_KIND);
    expect(result.verdict).toBe('PASS');
    expect(result.advisory).toBe('ADVISORY');
    expect(result.errors).toEqual([]);
    expect(result.checks).toMatchObject({
      fields: true,
      dates: true,
      order: true,
      sideEffects: true,
      logEntry: true,
      timing: true,
      gameDay: true,
    });
    expect(result.measured).toEqual({
      timeToOffSeconds: 40,
      offDurationSeconds: 20,
      restoreSeconds: 5,
    });
    expect(result.thresholds).toEqual({
      maxTimeToOffSeconds: 90,
      maxRestoreSeconds: 90,
    });
  });

  it('fails when time to off or restore exceeds the thresholds', () => {
    const slowOff = evaluateDrill({
      drill: drillFixture({ offVerifiedAt: '2026-12-20T10:03:00Z' }),
      config: CONFIG,
      now: NOW,
    });
    expect(slowOff.verdict).toBe('FAIL');
    expect(slowOff.checks.timing).toBe(false);
    expect(slowOff.errors.join(' ')).toMatch(/time to verify off/);

    const slowRestore = evaluateDrill({
      drill: drillFixture({ completedAt: '2026-12-20T10:04:00Z' }),
      config: CONFIG,
      now: NOW,
    });
    expect(slowRestore.verdict).toBe('FAIL');
    expect(slowRestore.checks.timing).toBe(false);
    expect(slowRestore.errors.join(' ')).toMatch(/restore took/);
  });

  it('fails without side-effect verification or audit log entry', () => {
    const sideEffects = evaluateDrill({
      drill: drillFixture({ sideEffects: { checked: true, healthy: false } }),
      config: CONFIG,
      now: NOW,
    });
    expect(sideEffects.verdict).toBe('FAIL');
    expect(sideEffects.checks.sideEffects).toBe(false);
    expect(sideEffects.errors.join(' ')).toMatch(/side effects/);

    const noLog = evaluateDrill({
      drill: drillFixture({ logEntry: { audit: false, reason: '' } }),
      config: CONFIG,
      now: NOW,
    });
    expect(noLog.verdict).toBe('FAIL');
    expect(noLog.checks.logEntry).toBe(false);
    expect(noLog.errors.join(' ')).toMatch(/log entry/);
  });

  it('fails on missing fields, bad environment/mode/flag, bad dates or future dates', () => {
    for (const [overrides, expected] of [
      [{ drillId: '' }, /drillId/],
      [{ mode: 'ad-hoc' }, /mode/],
      [{ environment: 'production' }, /environment/],
      [{ flag: 'checkout' }, /FEATURE_<NAME>/],
      [{ provider: 'other' }, /provider/],
      [{ startedAt: 'bad' }, /startedAt/],
      [{ flippedBackAt: '' }, /flippedBackAt/],
      [{ offVerifiedAt: '2026-12-20T09:59:00Z' }, /offVerifiedAt/],
      [{ loggedAt: '2026-12-20T10:00:45Z' }, /loggedAt/],
      [{ completedAt: '2026-12-20T09:00:00Z' }, /completedAt/],
      [{ completedAt: '2026-12-21T00:00:00Z' }, /future/],
    ]) {
      const result = evaluateDrill({
        drill: drillFixture(overrides),
        config: CONFIG,
        now: NOW,
      });
      expect(result.verdict).toBe('FAIL');
      expect(result.errors.join(' ')).toMatch(expected);
    }
    expect(
      evaluateDrill({ drill: null, config: CONFIG, now: NOW }).verdict
    ).toBe('FAIL');
    expect(
      evaluateDrill({ drill: drillFixture(), config: {}, now: NOW }).verdict
    ).toBe('FAIL');
    expect(
      evaluateDrill({ drill: drillFixture(), config: CONFIG, now: 'bad' })
        .verdict
    ).toBe('FAIL');
  });
});

describe('production game day evaluation (task 1.4)', () => {
  it('passes a low-risk production game day with stop condition and environment approval', () => {
    const result = evaluateDrill({
      drill: gameDayFixture(),
      config: CONFIG,
      now: NOW,
    });
    expect(result.verdict).toBe('PASS');
    expect(result.mode).toBe('game-day');
    expect(result.environment).toBe('production');
    expect(result.checks.gameDay).toBe(true);
  });

  it('fails without low-risk confirmation, stop condition, respected stop condition or approval', () => {
    for (const [overrides, expected] of [
      [{ lowRiskConfirmed: false }, /low-risk/],
      [{ stopCondition: 'abortar' }, /stop condition/],
      [{ stopConditionRespected: false }, /stop condition was not respected/],
      [{ approval: undefined }, /environment approval/],
      [
        { approval: { environment: 'staging', reviewersRequired: true } },
        /environment approval/,
      ],
      [{ environment: 'staging' }, /environment for game-day/],
    ]) {
      const result = evaluateDrill({
        drill: gameDayFixture(overrides),
        config: CONFIG,
        now: NOW,
      });
      expect(result.verdict).toBe('FAIL');
      expect(result.checks.gameDay).toBe(false);
      expect(result.errors.join(' ')).toMatch(expected);
    }
  });
});

describe('verify: static setup and wiring', () => {
  it('passes against the real repository files', () => {
    const report = verifyDrillSetup({
      config: CONFIG,
      root: ROOT,
      now: NOW,
    });
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.errors).toEqual([]);
    expect(report.checks).toEqual({
      config: true,
      drillWorkflow: true,
      gameDayWorkflow: true,
      noDeployGate: true,
      docs: true,
      pipelineBox: true,
    });
  });

  it('fails when workflows, docs or pipeline box are missing', () => {
    const report = verifyDrillSetup({
      config: CONFIG,
      root: tmpDir(),
      now: NOW,
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.checks.drillWorkflow).toBe(false);
    expect(report.checks.gameDayWorkflow).toBe(false);
    expect(report.checks.docs).toBe(false);
    expect(report.checks.pipelineBox).toBe(false);
    expect(report.errors.join(' ')).toMatch(/check failed: drillWorkflow/);
    expect(report.errors.join(' ')).toMatch(/check failed: gameDayWorkflow/);
  });

  it('fails invalid config and bad now', () => {
    const bad = clone(CONFIG);
    bad.cadence.production.scheduled = true;
    const report = verifyDrillSetup({ config: bad, root: ROOT, now: NOW });
    expect(report.verdict).toBe('FAIL');
    expect(report.checks.config).toBe(false);
    expect(report.errors.join(' ')).toMatch(/scheduled/);
    expect(
      verifyDrillSetup({ config: CONFIG, root: ROOT, now: 'bad' }).verdict
    ).toBe('FAIL');
  });
});

describe('CLI and attestation artifact (task 1.3)', () => {
  function runCli(args) {
    try {
      return {
        status: 0,
        stdout: execFileSync(process.execPath, [CLI, ...args], {
          cwd: ROOT,
          encoding: 'utf8',
        }),
      };
    } catch (error) {
      return {
        status: error.status,
        stdout: String(error.stdout || ''),
        stderr: String(error.stderr || ''),
      };
    }
  }

  it('evaluate writes the dated attestation on PASS and exits 0', () => {
    const dir = tmpDir();
    const drillPath = path.join(dir, 'drill.json');
    fs.writeFileSync(drillPath, JSON.stringify(drillFixture()));
    const out = path.join(dir, 'attestation.json');
    const result = runCli([
      'evaluate',
      '--drill',
      drillPath,
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/PASS/);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(ATTESTATION_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.generatedAt).toBe(NOW.toISOString());
    expect(report.measured).toEqual({
      timeToOffSeconds: 40,
      offDurationSeconds: 20,
      restoreSeconds: 5,
    });
    expect(DEFAULT_OUT_PATH).toContain('kill-switch-drill-attestation.json');
  });

  it('evaluate exits 1 on FAIL and 2 on bad args/files', () => {
    const dir = tmpDir();
    const drillPath = path.join(dir, 'drill.json');
    fs.writeFileSync(
      drillPath,
      JSON.stringify(drillFixture({ completedAt: '2026-12-20T10:30:00Z' }))
    );
    expect(
      runCli(['evaluate', '--drill', drillPath, '--now', NOW.toISOString()])
        .status
    ).toBe(1);
    expect(
      runCli(['evaluate', '--drill', path.join(dir, 'missing.json')]).status
    ).toBe(2);
    expect(runCli(['evaluate']).status).toBe(2);
    expect(
      runCli(['evaluate', '--drill', drillPath, '--now', 'bad']).status
    ).toBe(2);
    expect(runCli(['unknown']).status).toBe(2);
  });

  it('verify writes the report on PASS and exits 0', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'verify.json');
    const result = runCli(['verify', '--now', NOW.toISOString(), '--out', out]);
    expect(result.status).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
  });
});

describe('workflow wiring', () => {
  it('staging drill runs monthly with schedule, manual dispatch, enable gate and fail-closed guard', () => {
    expect(DRILL_WORKFLOW.on.schedule[0].cron).toBe('0 3 1 * *');
    expect(Object.keys(DRILL_WORKFLOW.on)).toContain('workflow_dispatch');
    const job = DRILL_WORKFLOW.jobs['kill-switch-drill'];
    expect(job).toBeTruthy();
    expect(job.if).toBe("vars.KILL_SWITCH_DRILL_ENABLED == 'true'");
    expect(job.permissions).toMatchObject({ contents: 'read' });
    const steps = job.steps;
    const runText = steps.map((s) => String(s.run || '')).join('\n');
    expect(runText).toMatch(/set -euo pipefail/);
    expect(runText).toMatch(/PATCH/);
    expect(runText).toMatch(/environments\/staging\/on/);
    expect(runText).toMatch(/"value":false/);
    expect(runText).toMatch(/"value":true/);
    expect(runText).toMatch(/sleep 30/);
    expect(runText).toMatch(/verify off/i);
    expect(runText).toMatch(/side effects|Efecto secundario/i);
    expect(runText).toMatch(/feature-flag-kill-switch\.mjs audit/);
    expect(runText).toMatch(/kill-switch-drill\.mjs evaluate/);
    expect(runText).toMatch(/trap restore_flag EXIT/);
    expect(runText).toMatch(/startedAt/);
    expect(runText).toMatch(/offVerifiedAt/);
    expect(runText).toMatch(/sideEffectsVerifiedAt/);
    expect(runText).toMatch(/flippedBackAt/);
    expect(runText).toMatch(/completedAt/);
    expect(
      steps.some(
        (s) =>
          s.uses?.startsWith('actions/upload-artifact@') &&
          String(s.with?.name || '').includes(
            'evidence-kill-switch-drill-${{ github.run_id }}'
          ) &&
          s.if === 'always()' &&
          s.with?.['retention-days'] === 90
      )
    ).toBe(true);
    expect(DRILL_WORKFLOW_TEXT).toMatch(/ADVISORY/);
    expect(DRILL_WORKFLOW_TEXT).toMatch(/monthly|mensual/i);
  });

  it('production game day is dispatch-only (no schedule), with production environment approval and stop condition', () => {
    expect(Object.keys(GAME_DAY_WORKFLOW.on)).toEqual(['workflow_dispatch']);
    expect(GAME_DAY_WORKFLOW_TEXT).not.toMatch(/^\s*schedule:/m);
    expect(GAME_DAY_WORKFLOW_TEXT).not.toMatch(/cron:/);
    const inputs = GAME_DAY_WORKFLOW.on.workflow_dispatch.inputs;
    expect(inputs.flag.required).toBe(true);
    expect(inputs.low_risk_confirmed.type).toBe('boolean');
    expect(inputs.low_risk_confirmed.required).toBe(true);
    expect(inputs.stop_condition.required).toBe(true);
    expect(inputs.reason.required).toBe(true);
    const job = GAME_DAY_WORKFLOW.jobs['kill-switch-game-day'];
    expect(job).toBeTruthy();
    expect(job.if).toBe("vars.KILL_SWITCH_GAME_DAY_ENABLED == 'true'");
    expect(job.environment).toBe('production');
    expect(job.permissions).toMatchObject({ contents: 'read' });
    const steps = job.steps;
    const runText = steps.map((s) => String(s.run || '')).join('\n');
    expect(runText).toMatch(/LOW_RISK_CONFIRMED/);
    expect(runText).toMatch(/STOP_CONDITION/);
    expect(runText).toMatch(/low_risk_confirmed/);
    expect(runText).toMatch(/lowRiskConfirmed: true/);
    expect(runText).toMatch(/stopConditionRespected/);
    expect(runText).toMatch(/environments\/production\/on/);
    expect(runText).toMatch(/feature-flag-kill-switch\.mjs audit/);
    expect(runText).toMatch(/kill-switch-drill\.mjs evaluate/);
    expect(runText).toMatch(/trap restore_flag EXIT/);
    expect(
      steps.some(
        (s) =>
          s.uses?.startsWith('actions/upload-artifact@') &&
          String(s.with?.name || '').includes(
            'evidence-kill-switch-game-day-${{ github.run_id }}'
          ) &&
          s.if === 'always()' &&
          s.with?.['retention-days'] === 90
      )
    ).toBe(true);
    expect(GAME_DAY_WORKFLOW_TEXT).toMatch(/ADVISORY/);
  });

  it('stays out of deploy.yml and docs/pipeline mark the change as existing', () => {
    const deploy = fs.readFileSync(
      path.join(ROOT, '.github', 'workflows', 'deploy.yml'),
      'utf8'
    );
    expect(deploy).not.toMatch(/kill-switch-drill/);
    const pipeline = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'ci-cd-pipeline-empresarial.md'),
      'utf8'
    );
    expect(pipeline).toMatch(
      /cd-stage11-kill-switch-drill \[ADVISORY\] \(exists\)/
    );
    const doc = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'stage11-kill-switch-drill.md'),
      'utf8'
    );
    expect(doc).toMatch(/monthly|mensual/i);
    expect(doc).toMatch(/quarterly|trimestral/i);
    expect(doc).toMatch(/ADVISORY/);
    expect(doc).toMatch(/flip/i);
    expect(doc).toMatch(/attestation|atestaci/i);
    expect(doc).toMatch(/stop condition/i);
  });
});
