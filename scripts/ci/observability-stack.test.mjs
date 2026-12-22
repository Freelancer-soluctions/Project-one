import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  REPORT_KIND,
  SIZING_FORMULA,
  SIZING_KIND,
  ROLLBACK_KIND,
  STAGE11_AGGREGATOR_REGISTRATION,
  buildRollbackPlan,
  computeRetentionBytes,
  evaluateBaselineThresholds,
  parseRetentionDays,
  validateConfig,
  verifyObservabilityStack,
} from './observability-stack.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CLI = path.join(ROOT, 'scripts', 'ci', 'observability-stack.mjs');
const CONFIG = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'config', 'observability-stack.json'), 'utf8')
);
const BASELINE = JSON.parse(
  fs.readFileSync(
    path.join(ROOT, 'e2e', 'performance', 'baseline.json'),
    'utf8'
  )
);
const ALERT_RULES = fs.readFileSync(
  path.join(ROOT, 'deploy', 'observability', 'alert-rules.yml'),
  'utf8'
);
const DASHBOARD = JSON.parse(
  fs.readFileSync(
    path.join(ROOT, 'deploy', 'observability', 'grafana-dashboard.json'),
    'utf8'
  )
);
const MODULE_MAIN = fs.readFileSync(
  path.join(ROOT, 'infrastructure', 'modules', 'observability', 'main.tf'),
  'utf8'
);
const NOW = new Date('2026-12-21T12:00:00Z');

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'obs-stack-'));
  createdDirs.push(dir);
  return dir;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

describe('configuration and hosting decision (tasks 1.1, 1.2, 2.3)', () => {
  it('validates the SSOT config as BLOCKING self-host with 30d retention', () => {
    expect(validateConfig(CONFIG)).toEqual([]);
    expect(CONFIG.verdict).toBe('BLOCKING');
    expect(CONFIG.hosting).toMatchObject({
      decision: 'self-host',
      status: 'recorded-in-design-md',
      computeTarget: 'ecs-fargate-efs',
    });
    expect(CONFIG.hosting.grafanaCloudFree).toMatchObject({
      series: 10000,
      logsTracesGb: 50,
      retentionDays: 14,
      constraint: '14d < 30d SLO window',
    });
    expect(CONFIG.hosting.grafanaCloudPro.status).toMatch(/deferred|budget/i);
    expect(CONFIG.retention).toMatchObject({
      time: '30d',
      minTimeDays: 30,
      sizePercent: 80,
      sizeSafetyNet: true,
      tsdbSizeGb: 20,
    });
    expect(CONFIG.sizing.formula).toBe(SIZING_FORMULA);
    expect(CONFIG.aggregatorRegistration).toEqual(
      STAGE11_AGGREGATOR_REGISTRATION
    );
  });

  it('rejects hosting, retention, sizing, dashboard, alerting and aggregator drift', () => {
    const cases = [
      (c) => (c.hosting.decision = 'grafana-cloud'),
      (c) => (c.hosting.grafanaCloudFree.constraint = 'ok'),
      (c) => (c.hosting.grafanaCloudPro.status = 'active'),
      (c) => (c.retention.time = '15d'),
      (c) => (c.retention.sizePercent = 90),
      (c) => (c.retention.sizePercent = 70),
      (c) => (c.retention.tsdbSizeGb = 0),
      (c) => (c.sizing.formula = 'size only'),
      (c) => (c.dashboards.panels = ['HTTP p95 latency (ms)']),
      (c) => (c.alerting.thresholds.p95Ms = 0),
      (c) => (c.alerting.rules = ['Stage8HighErrorRate']),
      (c) => (c.instrumentation.server.failClosed = false),
      (c) => (c.instrumentation.client.env = ['OTHER_ENV']),
      (c) => (c.provisioning.files = []),
      (c) => (c.rollback.action = 'redeploy'),
      (c) => (c.rollback.flags = ['--storage.tsdb.retention.time']),
      (c) => (c.aggregatorRegistration.job = 'other-job'),
      (c) => (c.verdict = 'ADVISORY'),
    ];
    for (const mutate of cases) {
      const config = clone(CONFIG);
      mutate(config);
      expect(validateConfig(config).length).toBeGreaterThan(0);
    }
  });
});

describe('retention sizing and rollback (tasks 1.1, 1.5, 2.4)', () => {
  it('parses retention days strictly', () => {
    expect(parseRetentionDays('30d')).toBe(30);
    expect(parseRetentionDays('45d')).toBe(45);
    expect(parseRetentionDays('30')).toBeNull();
    expect(parseRetentionDays('0d')).toBeNull();
    expect(parseRetentionDays(undefined)).toBeNull();
  });

  it('computeRetentionBytes applies seconds × samples/s × 1-2 bytes/sample', () => {
    expect(
      computeRetentionBytes({
        seconds: 30 * 86400,
        samplesPerSecond: 1000,
        bytesPerSample: 2,
      })
    ).toBe(5_184_000_000);
    expect(
      computeRetentionBytes({
        seconds: 30 * 86400,
        samplesPerSecond: 1000,
        bytesPerSample: 1,
      })
    ).toBe(2_592_000_000);
    expect(() =>
      computeRetentionBytes({
        seconds: 0,
        samplesPerSecond: 1000,
        bytesPerSample: 1,
      })
    ).toThrow(/seconds/);
    expect(() =>
      computeRetentionBytes({
        seconds: 30,
        samplesPerSecond: 0,
        bytesPerSample: 1,
      })
    ).toThrow(/samplesPerSecond/);
    expect(() =>
      computeRetentionBytes({
        seconds: 30,
        samplesPerSecond: 10,
        bytesPerSample: 3,
      })
    ).toThrow(/bytesPerSample/);
  });

  it('buildRollbackPlan sets observability_enable_retention_flags=false and lists both flags', () => {
    const plan = buildRollbackPlan(CONFIG, { now: NOW });
    expect(plan.kind).toBe(ROLLBACK_KIND);
    expect(plan.action).toBe('revert-retention-flags');
    expect(plan.terraformVariable).toBe('observability_enable_retention_flags');
    expect(plan.set).toEqual({
      observability_enable_retention_flags: false,
    });
    expect(plan.flagsRemoved).toEqual([
      '--storage.tsdb.retention.time',
      '--storage.tsdb.retention.size',
    ]);
    expect(plan.steps.length).toBeGreaterThanOrEqual(2);
    expect(plan.generatedAt).toBe(NOW.toISOString());
  });
});

describe('baseline Stage 8 thresholds (task 1.6)', () => {
  it('evaluateBaselineThresholds reads baseline.json and validates config, rules and dashboard', () => {
    expect(BASELINE.thresholds).toEqual({ p95Ms: 500, errorRate: 0.05 });
    const result = evaluateBaselineThresholds({
      baseline: BASELINE,
      config: CONFIG,
      alertRulesText: ALERT_RULES,
      dashboard: DASHBOARD,
    });
    expect(result.ok).toBe(true);
    expect(result.checks).toEqual({
      baselineMatchesConfig: true,
      latencyRule: true,
      errorRateRule: true,
      dashboardThresholds: true,
    });
  });

  it('detects threshold divergence in alert rules or dashboard', () => {
    const driftedRules = evaluateBaselineThresholds({
      baseline: BASELINE,
      config: CONFIG,
      alertRulesText: ALERT_RULES.replace('> 500', '> 650'),
      dashboard: DASHBOARD,
    });
    expect(driftedRules.ok).toBe(false);
    expect(driftedRules.errors.join(' ')).toMatch(/latency alert rule/);

    const driftedDashboard = clone(DASHBOARD);
    driftedDashboard.panels.find(
      (panel) => panel.title === 'HTTP error rate'
    ).fieldConfig.defaults.thresholds.steps = [{ color: 'red', value: 0.2 }];
    const result = evaluateBaselineThresholds({
      baseline: BASELINE,
      config: CONFIG,
      alertRulesText: ALERT_RULES,
      dashboard: driftedDashboard,
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/dashboard panels/);
  });
});

describe('verifyObservabilityStack (repo wiring)', () => {
  it('validates config, hosting, sizing, infra, dashboards, alerting, instrumentation, rollback and docs', () => {
    const report = verifyObservabilityStack({
      config: CONFIG,
      baseline: BASELINE,
      root: ROOT,
      now: NOW,
    });
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.errors).toEqual([]);
    expect(Object.values(report.checks).every(Boolean)).toBe(true);
    expect(report.baselineThresholds).toEqual({
      p95Ms: 500,
      errorRate: 0.05,
    });
  });

  it('verify fails when baseline drifts from alert rules', () => {
    const report = verifyObservabilityStack({
      config: CONFIG,
      baseline: { thresholds: { p95Ms: 650, errorRate: 0.05 } },
      root: ROOT,
      now: NOW,
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.checks.alerting).toBe(false);
    expect(report.errors.join(' ')).toMatch(/match Stage 8 baseline/);
  });

  it('verify fails when documentation, pipeline mark or retention flags are missing', () => {
    const missingDoc = verifyObservabilityStack({
      config: CONFIG,
      baseline: BASELINE,
      root: ROOT,
      now: NOW,
      overrides: {
        'docs/ci-cd/stage11-observability-stack.md': '',
      },
    });
    expect(missingDoc.verdict).toBe('FAIL');
    expect(missingDoc.errors.join(' ')).toMatch(/doc must document/);

    const missingMark = verifyObservabilityStack({
      config: CONFIG,
      baseline: BASELINE,
      root: ROOT,
      now: NOW,
      overrides: {
        'docs/ci-cd/ci-cd-pipeline-empresarial.md': 'sin marca de stage 11\n',
      },
    });
    expect(missingMark.checks.pipeline).toBe(false);

    const noRetentionFlag = verifyObservabilityStack({
      config: CONFIG,
      baseline: BASELINE,
      root: ROOT,
      now: NOW,
      overrides: {
        'infrastructure/modules/observability/main.tf': MODULE_MAIN.replace(
          '--storage.tsdb.retention.time=${var.prometheus_retention_time}',
          '--storage.tsdb.retention.time=15d'
        ),
      },
    });
    expect(noRetentionFlag.checks.infrastructure).toBe(false);
    expect(noRetentionFlag.errors.join(' ')).toMatch(
      /prometheus_retention_time/
    );
  });

  it('verify fails when telemetry wiring or deploy job is missing', () => {
    const noTelemetry = verifyObservabilityStack({
      config: CONFIG,
      baseline: BASELINE,
      root: ROOT,
      now: NOW,
      overrides: {
        'apps/server/src/config/telemetry.ts': 'export const noop = true;\n',
      },
    });
    expect(noTelemetry.checks.instrumentation).toBe(false);
    expect(noTelemetry.errors.join(' ')).toMatch(/server telemetry/);

    const noJob = verifyObservabilityStack({
      config: CONFIG,
      baseline: BASELINE,
      root: ROOT,
      now: NOW,
      overrides: {
        '.github/workflows/deploy.yml': 'name: deploy\n',
      },
    });
    expect(noJob.checks.deployJob).toBe(false);
    expect(noJob.errors.join(' ')).toMatch(/cd-stage11-observability-stack/);
  });
});

describe('CLI', () => {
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

  it('verify writes the dated report on PASS and exits 0', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'verify.json');
    const result = runCli(['verify', '--now', NOW.toISOString(), '--out', out]);
    expect(result.status).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.generatedAt).toBe(NOW.toISOString());
  });

  it('verify exits 1 on FAIL and 2 on bad args/files', () => {
    const dir = tmpDir();
    const badBaseline = path.join(dir, 'baseline.json');
    fs.writeFileSync(
      badBaseline,
      JSON.stringify({ thresholds: { p95Ms: 999, errorRate: 0.05 } })
    );
    const failed = runCli([
      'verify',
      '--baseline',
      badBaseline,
      '--out',
      path.join(dir, 'fail.json'),
    ]);
    expect(failed.status).toBe(1);
    expect(
      runCli(['verify', '--config', path.join(dir, 'missing.json')]).status
    ).toBe(2);
    expect(runCli(['verify', '--now', 'bad']).status).toBe(2);
    expect(runCli(['unknown']).status).toBe(2);
  });

  it('sizing computes and writes the report', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'sizing.json');
    const result = runCli([
      'sizing',
      '--days',
      '30',
      '--samples-per-second',
      '1000',
      '--bytes-per-sample',
      '2',
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(SIZING_KIND);
    expect(report.bytes).toBe(5_184_000_000);
    expect(report.formula).toBe(SIZING_FORMULA);
  });

  it('rollback writes the plan', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'rollback.json');
    const result = runCli([
      'rollback',
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    const plan = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(plan.kind).toBe(ROLLBACK_KIND);
    expect(plan.set.observability_enable_retention_flags).toBe(false);
  });
});

describe('workflow, pipeline and docs', () => {
  const DEPLOY_TEXT = fs.readFileSync(
    path.join(ROOT, '.github', 'workflows', 'deploy.yml'),
    'utf8'
  );
  const DEPLOY = parse(DEPLOY_TEXT);
  const PIPELINE = fs.readFileSync(
    path.join(ROOT, 'docs', 'ci-cd', 'ci-cd-pipeline-empresarial.md'),
    'utf8'
  );
  const DOC = fs.readFileSync(
    path.join(ROOT, 'docs', 'ci-cd', 'stage11-observability-stack.md'),
    'utf8'
  );

  it('deploy.yml has the observability-stack job with verification and 90d artifact', () => {
    const job = DEPLOY.jobs['cd-stage11-observability-stack'];
    expect(job).toBeTruthy();
    expect(job.name).toMatch(/Stage 11: Observability stack/);
    expect(job.if).toBe('success()');
    expect(job.permissions).toMatchObject({ contents: 'read' });
    const steps = job.steps;
    const runText = steps.map((s) => String(s.run || '')).join('\n');
    expect(runText).toMatch(/set -euo pipefail/);
    expect(runText).toMatch(
      /node scripts\/ci\/observability-stack\.mjs verify/
    );
    expect(
      steps.some(
        (s) =>
          s.uses?.startsWith('actions/upload-artifact@') &&
          String(s.with?.name || '').includes(
            'evidence-stage11-observability-stack-${{ github.run_id }}'
          ) &&
          s.if === 'always()' &&
          s.with?.['retention-days'] === 90
      )
    ).toBe(true);
    const harden = steps.find((s) =>
      String(s.uses || '').startsWith('step-security/harden-runner@')
    );
    expect(harden?.uses).toContain('1d88384fd173af6ecb012dfd0264a306b711241a');
  });

  it('pipeline marks the change as existing and the doc covers hosting, sizing and rollback', () => {
    expect(PIPELINE).toMatch(
      /cd-stage11-observability-stack \[BLOCKING\] \(exists\)/
    );
    expect(DOC).toMatch(/self-host/i);
    expect(DOC).toMatch(/Grafana Cloud/i);
    expect(DOC).toMatch(/14d\s*<\s*30d/);
    expect(DOC).toContain(SIZING_FORMULA);
    expect(DOC).toContain('--storage.tsdb.retention.time');
    expect(DOC).toContain('--storage.tsdb.retention.size');
    expect(DOC).toContain('observability_enable_retention_flags');
    expect(DOC).toMatch(/revertir.*flags/i);
    expect(DOC).toMatch(/OpenTelemetry/);
    expect(DOC).toMatch(/Stage8HighLatencyP95/);
  });

  it('deploy/observability files are valid and wired', () => {
    const prometheus = parse(
      fs.readFileSync(
        path.join(ROOT, 'deploy', 'observability', 'prometheus.yml'),
        'utf8'
      )
    );
    expect(prometheus.rule_files).toBeTruthy();
    const scrape = prometheus.scrape_configs?.find(
      (item) => item.job_name === 'api'
    );
    expect(scrape?.metrics_path).toBe('/metrics');
    expect(scrape?.static_configs[0].targets).toContain('api:3000');
    const collector = parse(
      fs.readFileSync(
        path.join(ROOT, 'deploy', 'observability', 'otel-collector.yml'),
        'utf8'
      )
    );
    expect(collector.receivers.otlp.protocols.http.endpoint).toMatch(/4318/);
    expect(collector.exporters.prometheus.endpoint).toMatch(/8889/);
    const rules = parse(ALERT_RULES);
    expect(rules.groups[0].rules.map((rule) => rule.alert)).toEqual([
      'Stage8HighLatencyP95',
      'Stage8HighErrorRate',
    ]);
    expect(DASHBOARD.uid).toBe(CONFIG.dashboards.uid);
    expect(DASHBOARD.panels.map((panel) => panel.title)).toEqual(
      CONFIG.dashboards.panels
    );
  });
});
