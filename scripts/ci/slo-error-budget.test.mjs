import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  ALERTS_KIND,
  BUDGET_STATE_KIND,
  DEFAULT_CONFIG_PATH,
  PIPELINE_MARK,
  VERIFY_KIND,
  evaluateBudgetState,
  evaluateBurnRateAlerts,
  validateConfig,
  verifySloErrorBudget,
} from './slo-error-budget.mjs';
import { evaluateErrorBudgetGate } from './stage9-governance-gate.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CLI = path.join(ROOT, 'scripts', 'ci', 'slo-error-budget.mjs');
const CONFIG_PATH = path.join(ROOT, DEFAULT_CONFIG_PATH);
const ALERTS_SAMPLE_PATH = path.join(
  ROOT,
  'config',
  'slo-error-budget.synthetic-load-sample.json'
);
const BUDGET_SAMPLE_PATH = path.join(
  ROOT,
  'config',
  'slo-error-budget.sample-budget-input.json'
);
const RULES_PATH = path.join(
  ROOT,
  'deploy',
  'observability',
  'alert-rules.yml'
);
const CONFIG = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
const ALERTS_SAMPLE = JSON.parse(fs.readFileSync(ALERTS_SAMPLE_PATH, 'utf8'));
const BUDGET_SAMPLE = JSON.parse(fs.readFileSync(BUDGET_SAMPLE_PATH, 'utf8'));
const RULES_TEXT = fs.readFileSync(RULES_PATH, 'utf8');
const NOW = new Date('2026-12-21T12:00:00Z');

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slo-error-budget-'));
  createdDirs.push(dir);
  return dir;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

describe('SLO config (task 1.1)', () => {
  it('validates the shipped config', () => {
    expect(validateConfig(CONFIG)).toEqual([]);
    expect(CONFIG.verdict).toBe('BLOCKING');
    expect(CONFIG.owner).toBe('platform-team');
    expect(CONFIG.slo.target).toBe(0.999);
    expect(CONFIG.slo.windowDays).toBe(28);
    expect(CONFIG.slo.sli.availability).toBeTruthy();
    expect(CONFIG.slo.sli.latency.thresholdMs).toBe(500);
    expect(CONFIG.burnRateAlerts.map((a) => a.burnRate)).toEqual([14.4, 6, 1]);
  });

  it('rejects drift in SLO, burn rates, exclusion, policy and low-traffic guidance', () => {
    const cases = [
      (c) => (c.change = 'other'),
      (c) => (c.verdict = 'ADVISORY'),
      (c) => (c.owner = ''),
      (c) => (c.slo.target = 0.99),
      (c) => (c.slo.windowDays = 14),
      (c) =>
        (c.slo.sli.availability.totalQuery =
          'sum(rate(http_requests_total[5m]))'),
      (c) => (c.slo.sli.latency.thresholdMs = 0),
      (c) => (c.burnRateAlerts[0].burnRate = 10),
      (c) => (c.burnRateAlerts[1].longWindow = '1h'),
      (c) => (c.burnRateAlerts[2].action = 'page'),
      (c) => (c.trafficExclusion.metricLabel = 'traffic'),
      (c) => (c.trafficExclusion.markers.smoke.header = 'X-Other'),
      (c) => (c.trafficExclusion.markers.load = null),
      (c) => (c.errorBudgetPolicy.freezeThresholdPercent = 90),
      (c) => (c.errorBudgetPolicy.postmortemThresholdPercentOfBudget = 10),
      (c) => (c.errorBudgetPolicy.exemptions = ['P0']),
      (c) => (c.errorBudgetPolicy.stage9Gate.flag = '--budget'),
      (c) => (c.lowTrafficGuidance.perService = []),
      (c) => (c.lowTrafficGuidance.perService[0].longerWindows = ['6h']),
      (c) => (c.aggregatorRegistration.mode = 'other'),
    ];
    for (const mutate of cases) {
      const config = clone(CONFIG);
      mutate(config);
      expect(validateConfig(config).length).toBeGreaterThan(0);
    }
  });

  it('defines per-service low-traffic absolute counts and longer windows', () => {
    const services = CONFIG.lowTrafficGuidance.perService;
    expect(services.some((entry) => entry.service === 'api')).toBe(true);
    for (const entry of services) {
      expect(entry.absoluteErrorThreshold).toBeGreaterThan(0);
      expect(entry.absoluteWindow).toBe('1h');
      expect(entry.longerWindows.length).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('multi-window burn-rate alerts (task 1.2)', () => {
  it('fires all three burn-rate rules under synthetic load (page/page/ticket)', () => {
    const report = evaluateBurnRateAlerts({
      config: CONFIG,
      input: ALERTS_SAMPLE,
      now: NOW,
    });
    expect(report.kind).toBe(ALERTS_KIND);
    expect(report.errors).toEqual([]);
    expect(report.fired).toEqual([
      'SloErrorBudgetBurnRate14x',
      'SloErrorBudgetBurnRate6x',
      'SloErrorBudgetBurnRate1x',
    ]);
    const byAction = Object.fromEntries(
      report.alerts.map((alert) => [alert.action, alert])
    );
    expect(byAction.page).toBeTruthy();
    expect(byAction.ticket).toBeTruthy();
    expect(
      report.alerts.find((a) => a.name === 'SloErrorBudgetBurnRate14x')
        .longWindow.errorRatio
    ).toBe(0.02);
  });

  it('does not fire when user traffic is below threshold', () => {
    const windows = {};
    for (const key of ['1h', '5m', '6h', '30m', '3d']) {
      windows[key] = {
        totalRequests: 1000,
        totalErrors: 0,
        markedRequests: 0,
        markedErrors: 0,
      };
    }
    const report = evaluateBurnRateAlerts({
      config: CONFIG,
      input: { service: 'api', windows },
      now: NOW,
    });
    expect(report.errors).toEqual([]);
    expect(report.fired).toEqual([]);
  });

  it('excludes marked traffic from error ratio and burn-rate alerts', () => {
    const windows = {};
    for (const key of ['1h', '5m', '6h', '30m', '3d']) {
      windows[key] = {
        totalRequests: 2000,
        totalErrors: 1000,
        markedRequests: 1000,
        markedErrors: 1000,
      };
    }
    const report = evaluateBurnRateAlerts({
      config: CONFIG,
      input: { service: 'api', windows },
      now: NOW,
    });
    expect(report.errors).toEqual([]);
    expect(report.fired).toEqual([]);
    expect(report.alerts[0].longWindow.errorRatio).toBe(0);
  });

  it('reports invalid window data', () => {
    const report = evaluateBurnRateAlerts({
      config: CONFIG,
      input: { windows: { '1h': { totalRequests: 0, totalErrors: 5 } } },
      now: NOW,
    });
    expect(report.errors.length).toBeGreaterThan(0);
  });
});

describe('error budget state and Stage 9 freeze (task 1.3)', () => {
  it('marks a healthy budget state without freeze', () => {
    const state = evaluateBudgetState({
      config: CONFIG,
      input: BUDGET_SAMPLE,
      now: NOW,
    });
    expect(state.kind).toBe(BUDGET_STATE_KIND);
    expect(state.errors).toEqual([]);
    expect(state.status).toBe('OK');
    expect(state.budgetConsumedPercent).toBe(9.92);
    expect(state.exhausted).toBe(false);
    expect(state.freeze.active).toBe(false);
    expect(state.postmortemMandated).toBe(false);
    expect(state.requiredPostmortemPending).toBe(false);
    const gate = evaluateErrorBudgetGate({ state, now: NOW });
    expect(gate.status).toBe('PASS');
    expect(gate.active).toBe(false);
  });

  it('freezes non-P0/non-security changes when budget exceeds 100%', () => {
    const state = evaluateBudgetState({
      config: CONFIG,
      input: { ...clone(BUDGET_SAMPLE), badMinutes: 45, incidents: [] },
      now: NOW,
    });
    expect(state.exhausted).toBe(true);
    expect(state.status).toBe('EXHAUSTED');
    expect(state.freeze.active).toBe(true);
    const gate = evaluateErrorBudgetGate({ state, now: NOW });
    expect(gate.status).toBe('FAIL');
    expect(gate.active).toBe(true);
    expect(gate.exhausted).toBe(true);
    expect(gate.errors.join(' ')).toMatch(/freeze activo/);
  });

  it('does not treat exactly 100% consumed as exceeded', () => {
    const state = evaluateBudgetState({
      config: CONFIG,
      input: { ...clone(BUDGET_SAMPLE), badMinutes: 40.32, incidents: [] },
      now: NOW,
    });
    expect(state.budgetConsumedPercent).toBe(100);
    expect(state.exhausted).toBe(false);
  });

  it('allows P0 and security changes during freeze', () => {
    const state = evaluateBudgetState({
      config: CONFIG,
      input: { ...clone(BUDGET_SAMPLE), badMinutes: 45, incidents: [] },
      now: NOW,
    });
    const p0 = evaluateErrorBudgetGate({ state, labels: ['P0'], now: NOW });
    expect(p0.status).toBe('PASS');
    expect(p0.active).toBe(true);
    expect(p0.exempt).toBe(true);
    expect(p0.exemptCategory).toBe('P0');
    const security = evaluateErrorBudgetGate({
      state,
      labels: ['security-fix'],
      now: NOW,
    });
    expect(security.status).toBe('PASS');
    expect(security.exemptCategory).toBe('security');
    const priority = evaluateErrorBudgetGate({
      state,
      priority: 'p0',
      now: NOW,
    });
    expect(priority.status).toBe('PASS');
    const changeType = evaluateErrorBudgetGate({
      state,
      changeType: 'security',
      now: NOW,
    });
    expect(changeType.status).toBe('PASS');
  });

  it('requires postmortem when one incident exceeds 20% of budget', () => {
    const pending = evaluateBudgetState({
      config: CONFIG,
      input: {
        ...clone(BUDGET_SAMPLE),
        badMinutes: 20,
        incidents: [{ id: 'INC-1', badMinutes: 20 }],
      },
      now: NOW,
    });
    expect(pending.incidents[0].budgetPercent).toBeGreaterThan(20);
    expect(pending.postmortemMandated).toBe(true);
    expect(pending.requiredPostmortemPending).toBe(true);
    const gate = evaluateErrorBudgetGate({
      state: pending,
      labels: ['P0'],
      now: NOW,
    });
    expect(gate.status).toBe('FAIL');
    expect(gate.errors.join(' ')).toMatch(/postmortem obligatorio/);

    const completed = evaluateBudgetState({
      config: CONFIG,
      input: {
        ...clone(BUDGET_SAMPLE),
        badMinutes: 20,
        incidents: [
          {
            id: 'INC-1',
            badMinutes: 20,
            postmortemCompletedAt: '2026-12-20T12:00:00Z',
          },
        ],
      },
      now: NOW,
    });
    expect(completed.postmortemMandated).toBe(true);
    expect(completed.requiredPostmortemPending).toBe(false);
    expect(evaluateErrorBudgetGate({ state: completed, now: NOW }).status).toBe(
      'PASS'
    );
  });

  it('fails closed on invalid, stale, future or wrong-kind budget state', () => {
    const state = evaluateBudgetState({
      config: CONFIG,
      input: BUDGET_SAMPLE,
      now: NOW,
    });
    const wrongKind = { ...clone(state), kind: 'other' };
    expect(evaluateErrorBudgetGate({ state: wrongKind, now: NOW }).status).toBe(
      'FAIL'
    );
    const badWindow = { ...clone(state), windowDays: 31 };
    expect(evaluateErrorBudgetGate({ state: badWindow, now: NOW }).status).toBe(
      'FAIL'
    );
    const stale = evaluateBudgetState({
      config: CONFIG,
      input: BUDGET_SAMPLE,
      now: new Date('2026-12-19T00:00:00Z'),
    });
    expect(evaluateErrorBudgetGate({ state: stale, now: NOW }).status).toBe(
      'FAIL'
    );
    const future = evaluateBudgetState({
      config: CONFIG,
      input: BUDGET_SAMPLE,
      now: new Date('2026-12-22T00:00:00Z'),
    });
    expect(
      evaluateErrorBudgetGate({ state: future, now: NOW }).errors.join(' ')
    ).toMatch(/futuro/);
    expect(evaluateErrorBudgetGate({ state: 'bad', now: NOW }).status).toBe(
      'FAIL'
    );
  });

  it('rejects invalid budget input', () => {
    const negative = evaluateBudgetState({
      config: CONFIG,
      input: { badMinutes: -1 },
      now: NOW,
    });
    expect(negative.errors.join(' ')).toMatch(/badMinutes/);
    const badIncident = evaluateBudgetState({
      config: CONFIG,
      input: { badMinutes: 5, incidents: [{ id: '', badMinutes: -1 }] },
      now: NOW,
    });
    expect(badIncident.errors.length).toBeGreaterThan(0);
  });
});

describe('repository verification (tasks 1.2, 1.4, 1.5, 2.1, 2.2)', () => {
  it('passes verify against the repository assets', () => {
    const report = verifySloErrorBudget({
      config: CONFIG,
      root: ROOT,
      now: NOW,
    });
    expect(report.kind).toBe(VERIFY_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.errors).toEqual([]);
    expect(report.checks).toEqual({
      config: true,
      burnRateRules: true,
      trafficExclusion: true,
      baseline: true,
      stage9Wiring: true,
      lowTraffic: true,
      workflow: true,
      documentation: true,
      traceability: true,
      pipeline: true,
    });
  });

  it('fails when a rule misses traffic exclusion or threshold', () => {
    const report = verifySloErrorBudget({
      config: CONFIG,
      root: ROOT,
      now: NOW,
      overrides: {
        'deploy/observability/alert-rules.yml': RULES_TEXT.replaceAll(
          'traffic_marker="user"',
          'traffic_marker="all"'
        ),
      },
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.checks.burnRateRules).toBe(false);
  });

  it('fails when Stage 9 wiring is missing from deploy.yml', () => {
    const deployText = fs.readFileSync(
      path.join(ROOT, '.github', 'workflows', 'deploy.yml'),
      'utf8'
    );
    const report = verifySloErrorBudget({
      config: CONFIG,
      root: ROOT,
      now: NOW,
      overrides: {
        '.github/workflows/deploy.yml': deployText.replaceAll(
          '--error-budget-state',
          '--other-flag'
        ),
      },
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.checks.stage9Wiring).toBe(false);
  });

  it('wires the deploy job, Stage 9 gate flags and pipeline mark', () => {
    const deployRaw = fs.readFileSync(
      path.join(ROOT, '.github', 'workflows', 'deploy.yml'),
      'utf8'
    );
    const deploy = parse(deployRaw);
    const job = deploy.jobs['cd-stage11-slo-error-budget'];
    expect(job).toBeTruthy();
    expect(String(job.if)).toContain('success()');
    const jobText = JSON.stringify(job);
    expect(jobText).toContain('slo-error-budget.mjs verify');
    expect(jobText).toContain('slo-error-budget.mjs alerts');
    expect(jobText).toContain('slo-error-budget.mjs budget-state');
    expect(jobText).toContain('evidence-stage11-slo-error-budget-');
    expect(jobText).toContain('"retention-days":90');
    const gateJob = deploy.jobs['cd-stage9-governance-gate'];
    const gateText = JSON.stringify(gateJob);
    expect(gateText).toContain('--error-budget-state');
    expect(gateText).toContain('STAGE9_ERROR_BUDGET_STATE_PATH');
    expect(gateText).toContain('--priority');
    expect(gateText).toContain('--change-type');
    const pipeline = fs
      .readFileSync(
        path.join(ROOT, 'docs', 'ci-cd', 'ci-cd-pipeline-empresarial.md'),
        'utf8'
      )
      .split(/\r?\n/);
    const line = pipeline.find((entry) => entry.includes(PIPELINE_MARK));
    expect(line).toBeTruthy();
    expect(line.length).toBe(100);
  });
});

describe('CLI', () => {
  it('verify, alerts and budget-state pass on fixtures', () => {
    const dir = tmpDir();
    const verifyOut = path.join(dir, 'verify.json');
    const verify = spawnSync(
      process.execPath,
      [
        CLI,
        'verify',
        '--config',
        CONFIG_PATH,
        '--now',
        NOW.toISOString(),
        '--out',
        verifyOut,
      ],
      { cwd: ROOT, encoding: 'utf8' }
    );
    expect(verify.status).toBe(0);
    expect(JSON.parse(fs.readFileSync(verifyOut, 'utf8')).verdict).toBe('PASS');

    const alertsOut = path.join(dir, 'alerts.json');
    const alerts = spawnSync(
      process.execPath,
      [
        CLI,
        'alerts',
        '--config',
        CONFIG_PATH,
        '--input',
        ALERTS_SAMPLE_PATH,
        '--now',
        NOW.toISOString(),
        '--out',
        alertsOut,
      ],
      { cwd: ROOT, encoding: 'utf8' }
    );
    expect(alerts.status).toBe(0);
    const alertsReport = JSON.parse(fs.readFileSync(alertsOut, 'utf8'));
    expect(alertsReport.fired).toEqual([
      'SloErrorBudgetBurnRate14x',
      'SloErrorBudgetBurnRate6x',
      'SloErrorBudgetBurnRate1x',
    ]);

    const stateOut = path.join(dir, 'error-budget-state.json');
    const state = spawnSync(
      process.execPath,
      [
        CLI,
        'budget-state',
        '--config',
        CONFIG_PATH,
        '--input',
        BUDGET_SAMPLE_PATH,
        '--now',
        NOW.toISOString(),
        '--out',
        stateOut,
      ],
      { cwd: ROOT, encoding: 'utf8' }
    );
    expect(state.status).toBe(0);
    const stateReport = JSON.parse(fs.readFileSync(stateOut, 'utf8'));
    expect(stateReport.kind).toBe(BUDGET_STATE_KIND);
    expect(stateReport.status).toBe('OK');
  });

  it('exits 2 for missing input or unknown subcommand', () => {
    expect(
      spawnSync(process.execPath, [CLI, 'alerts'], { cwd: ROOT }).status
    ).toBe(2);
    expect(
      spawnSync(process.execPath, [CLI, 'budget-state'], { cwd: ROOT }).status
    ).toBe(2);
    expect(
      spawnSync(process.execPath, [CLI, 'nope'], { cwd: ROOT }).status
    ).toBe(2);
  });
});
