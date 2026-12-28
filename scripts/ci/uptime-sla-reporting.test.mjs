import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG_PATH,
  EXPECTED_CRON,
  PIPELINE_MARK,
  REPORT_KIND,
  UPTIME_REPORT_KIND,
  WATCHDOG_KIND,
  evaluateUptime,
  evaluateWatchdog,
  validateConfig,
  verifyUptimeSlaReporting,
} from './uptime-sla-reporting.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CLI = path.join(ROOT, 'scripts', 'ci', 'uptime-sla-reporting.mjs');
const CONFIG = JSON.parse(
  fs.readFileSync(path.join(ROOT, DEFAULT_CONFIG_PATH), 'utf8')
);
const TRAFFIC_PATH = path.join(ROOT, CONFIG.verification.sampleTraffic);
const TRAFFIC = JSON.parse(fs.readFileSync(TRAFFIC_PATH, 'utf8'));
const WATCHDOG_PATH = path.join(ROOT, CONFIG.verification.sampleWatchdog);
const WATCHDOG = JSON.parse(fs.readFileSync(WATCHDOG_PATH, 'utf8'));
const NOW = new Date('2026-12-21T12:00:00Z');

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs)
    fs.rmSync(dir, { recursive: true, force: true });
});

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uptime-sla-'));
  createdDirs.push(dir);
  return dir;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function traffic(overrides = {}) {
  return { ...clone(TRAFFIC), ...overrides };
}

function watchdog(overrides = {}) {
  return { ...clone(WATCHDOG), ...overrides };
}

describe('provider decision and ToS verification (task 1.1)', () => {
  it('selects Healthchecks.io Hobbyist with verified ToS and UptimeRobot excluded', () => {
    expect(validateConfig(CONFIG)).toEqual([]);
    expect(CONFIG.provider.selected).toBe('healthchecks.io');
    expect(CONFIG.provider.plan).toBe('Hobbyist');
    expect(CONFIG.provider.freeChecks).toBe(20);
    expect(CONFIG.provider.pingUrlSecret).toBe('HEALTHCHECKS_PING_URL');
    expect(CONFIG.provider.checkSchedule).toBe(EXPECTED_CRON);
    expect(CONFIG.provider.tos.termsUrl).toBe('https://healthchecks.io/terms');
    expect(CONFIG.provider.tos.result).toBe('verified-with-caveat');
    expect(CONFIG.provider.tos.commercialUse).toMatch(/comercial|commercial/i);
    expect(CONFIG.provider.alternatives.uptimerobot.heartbeatIncluded).toBe(
      false
    );
    expect(CONFIG.provider.alternatives['better-stack'].freeChecks).toBe(10);
    expect(CONFIG.provider.alternatives.cronitor.freeChecks).toBe(5);
  });

  it('requires tolerance greater than expected schedule delay', () => {
    expect(CONFIG.provider.toleranceMinutes).toBe(900);
    expect(CONFIG.provider.graceMinutes).toBe(900);
    expect(CONFIG.provider.expectedScheduleDelayMinutes).toBe(840);
    expect(CONFIG.provider.toleranceMinutes).toBeGreaterThan(
      CONFIG.provider.expectedScheduleDelayMinutes
    );
    expect(CONFIG.provider.graceMinutes).toBe(CONFIG.provider.toleranceMinutes);
  });

  it('rejects provider configs without ToS verification, heartbeat or tolerance > delay', () => {
    const cases = [
      [(c) => (c.provider.selected = 'better-stack'), /provider\.selected/],
      [(c) => (c.provider.plan = 'Free'), /provider\.plan/],
      [(c) => (c.provider.freeChecks = 10), /freeChecks/],
      [(c) => (c.provider.pingUrlSecret = 'PING_URL'), /pingUrlSecret/],
      [(c) => (c.provider.checkSchedule = '0 * * * *'), /checkSchedule/],
      [
        (c) => {
          c.provider.toleranceMinutes = 840;
          c.provider.graceMinutes = 840;
        },
        /must exceed/,
      ],
      [
        (c) => {
          c.provider.graceMinutes = 600;
        },
        /graceMinutes/,
      ],
      [(c) => delete c.provider.tos.commercialUse, /commercialUse/],
      [(c) => (c.provider.tos.result = 'unknown'), /tos\.result/],
      [
        (c) => (c.provider.alternatives.uptimerobot.heartbeatIncluded = true),
        /heartbeatIncluded/,
      ],
      [
        (c) => (c.provider.alternatives['better-stack'].freeChecks = 5),
        /better-stack\.freeChecks/,
      ],
      [(c) => (c.provider.provisioning.status = 'done'), /provisioning/],
      [(c) => (c.workflow.path = 'other.yml'), /workflow/],
    ];
    for (const [mutate, expected] of cases) {
      const config = clone(CONFIG);
      mutate(config);
      expect(validateConfig(config).join(' ')).toMatch(expected);
    }
    expect(validateConfig(null).join(' ')).toMatch(/object/);
  });
});

describe('heartbeat in synthetic-monitoring.yml (task 1.2)', () => {
  it('wires the heartbeat step into synthetic-monitoring.yml with if: always() and secret', () => {
    const workflow = fs.readFileSync(
      path.join(ROOT, CONFIG.workflow.path),
      'utf8'
    );
    expect(workflow).toContain(CONFIG.workflow.heartbeatStep);
    expect(workflow).toContain('if: always()');
    expect(workflow).toContain('secrets.HEALTHCHECKS_PING_URL');
    expect(workflow).toContain('curl -fsS --retry 3 --max-time 10');
    expect(workflow).toContain(`cron: '${EXPECTED_CRON}'`);
    expect(workflow).toContain(
      "if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'"
    );
    expect(workflow).toContain('--grep @smoke');
    expect(workflow).not.toMatch(/checkly/i);
    const heartbeatIndex = workflow.indexOf(CONFIG.workflow.heartbeatStep);
    expect(heartbeatIndex).toBeGreaterThan(
      workflow.indexOf('Upload synthetic monitoring evidence')
    );
  });

  it('evaluates a missed run as DOWN with alert', () => {
    const result = evaluateWatchdog({
      config: CONFIG,
      input: WATCHDOG,
      now: NOW,
    });
    expect(result.kind).toBe(WATCHDOG_KIND);
    expect(result.verdict).toBe('PASS');
    expect(result.elapsedMinutes).toBe(1440);
    expect(result.status).toBe('DOWN');
    expect(result.late).toBe(true);
    expect(result.alert).toBe(true);
    expect(result.alertAt).toBe('2026-12-21T09:00:00.000Z');
    expect(result.errors).toEqual([]);
  });

  it('evaluates a late ping as LATE without alert', () => {
    const result = evaluateWatchdog({
      config: CONFIG,
      input: WATCHDOG,
      now: new Date('2026-12-21T04:00:00Z'),
    });
    expect(result.status).toBe('LATE');
    expect(result.late).toBe(true);
    expect(result.alert).toBe(false);
  });

  it('evaluates a healthy ping as UP', () => {
    const result = evaluateWatchdog({
      config: CONFIG,
      input: WATCHDOG,
      now: new Date('2026-12-20T17:00:00Z'),
    });
    expect(result.status).toBe('UP');
    expect(result.late).toBe(false);
    expect(result.alert).toBe(false);
  });

  it('rejects future pings, invalid cron and invalid dates', () => {
    const cases = [
      [{ lastPingAt: 'bad' }, /lastPingAt/],
      [{ lastPingAt: '2026-12-22T00:00:00Z' }, /future/],
      [{ expectedCron: '0 * * * *' }, /expectedCron/],
    ];
    for (const [overrides, expected] of cases) {
      const result = evaluateWatchdog({
        config: CONFIG,
        input: watchdog(overrides),
        now: NOW,
      });
      expect(result.verdict).toBe('FAIL');
      expect(result.alert).toBe(false);
      expect(result.errors.join(' ')).toMatch(expected);
    }
    expect(
      evaluateWatchdog({ config: CONFIG, input: null, now: NOW }).verdict
    ).toBe('FAIL');
    const badConfig = clone(CONFIG);
    badConfig.provider.toleranceMinutes = 840;
    expect(
      evaluateWatchdog({
        config: badConfig,
        input: WATCHDOG,
        now: NOW,
      }).errors.join(' ')
    ).toMatch(/toleranceMinutes/);
  });
});

describe('uptime from real traffic (task 1.3)', () => {
  it('computes uptime from real traffic and excludes marked traffic', () => {
    const result = evaluateUptime({
      config: CONFIG,
      input: TRAFFIC,
      now: NOW,
    });
    expect(result.kind).toBe(UPTIME_REPORT_KIND);
    expect(result.verdict).toBe('PASS');
    expect(result.uptimePercent).toBe(99.95);
    expect(result.targetPercent).toBe(99.9);
    expect(result.meetsTarget).toBe(true);
    expect(result.status).toBe('MEETS_TARGET');
    expect(result.window.days).toBe(30);
    expect(result.window.rolling).toBe(true);
    expect(result.requests).toMatchObject({
      total: 1012000,
      bad: 1500,
      markedExcluded: 12000,
      markedBadExcluded: 1000,
      userRequests: 1000000,
      userBadRequests: 500,
      userGoodRequests: 999500,
    });
    expect(result.downtime.allowedMinutes).toBe(43.2);
    expect(result.downtime.observedMinutes).toBe(21.6);
    expect(result.errors).toEqual([]);
  });

  it('reports below target when uptime is under 99.9%', () => {
    const result = evaluateUptime({
      config: CONFIG,
      input: traffic({ badRequests: 2500 }),
      now: NOW,
    });
    expect(result.verdict).toBe('PASS');
    expect(result.uptimePercent).toBe(99.85);
    expect(result.meetsTarget).toBe(false);
    expect(result.status).toBe('BELOW_TARGET');
  });

  it('accepts the Prometheus source with the same real-traffic counts', () => {
    const result = evaluateUptime({
      config: CONFIG,
      input: traffic({ source: 'prometheus' }),
      now: NOW,
    });
    expect(result.verdict).toBe('PASS');
    expect(result.source).toBe('prometheus');
    expect(result.meetsTarget).toBe(true);
  });

  it('rejects invalid counters or window outside 30/90 days', () => {
    const cases = [
      [{ totalRequests: -1 }, /totalRequests/],
      [{ badRequests: 2000000 }, /badRequests cannot exceed/],
      [{ markedRequests: 2000000 }, /markedRequests cannot exceed/],
      [
        { markedRequests: 100, markedBadRequests: 200 },
        /markedBadRequests cannot exceed markedRequests/,
      ],
      [
        { markedBadRequests: 2000 },
        /markedBadRequests cannot exceed badRequests/,
      ],
      [
        {
          totalRequests: 100,
          badRequests: 90,
          markedRequests: 50,
          markedBadRequests: 10,
        },
        /user bad requests cannot exceed user requests/,
      ],
      [
        {
          windowStart: '2026-12-14T12:00:00Z',
          windowEnd: '2026-12-21T12:00:00Z',
        },
        /window must cover/,
      ],
      [
        { windowStart: 'bad', windowEnd: '2026-12-21T12:00:00Z' },
        /windowStart and windowEnd/,
      ],
      [{ source: 'synthetic' }, /source must be one of/],
    ];
    for (const [overrides, expected] of cases) {
      const result = evaluateUptime({
        config: CONFIG,
        input: traffic(overrides),
        now: NOW,
      });
      expect(result.verdict).toBe('FAIL');
      expect(result.uptimePercent).toBeNull();
      expect(result.meetsTarget).toBe(false);
      expect(result.errors.join(' ')).toMatch(expected);
    }
    expect(
      evaluateUptime({ config: CONFIG, input: null, now: NOW }).verdict
    ).toBe('FAIL');
  });

  it('uses a rolling 30-day default window when dates are omitted', () => {
    const input = traffic();
    delete input.windowStart;
    delete input.windowEnd;
    const result = evaluateUptime({ config: CONFIG, input, now: NOW });
    expect(result.verdict).toBe('PASS');
    expect(result.window.days).toBe(30);
    expect(result.window.end).toBe('2026-12-21T12:00:00.000Z');
    expect(result.window.start).toBe('2026-11-21T12:00:00.000Z');
  });

  it('rejects config without real-traffic window, sources or exclusion', () => {
    const cases = [
      [(c) => (c.uptime.targetPercent = 99.5), /targetPercent/],
      [(c) => (c.uptime.windowDays = 7), /windowDays/],
      [(c) => (c.uptime.rolling = false), /rolling/],
      [(c) => (c.uptime.sources = ['alb']), /sources must include/],
      [(c) => (c.uptime.primarySource = 'prometheus'), /primarySource/],
      [
        (c) => (c.uptime.computation.excludeMarkedTraffic = false),
        /excludeMarkedTraffic/,
      ],
      [
        (c) =>
          (c.uptime.computation.prometheusQuery =
            'sum(rate(http_requests_total[5m]))'),
        /prometheusQuery/,
      ],
      [
        (c) => (c.uptime.computation.albBadMetric = 'HTTPCode_ELB_5XX_Count'),
        /ALB metrics/,
      ],
      [(c) => (c.uptime.reportKind = 'other'), /reportKind/],
    ];
    for (const [mutate, expected] of cases) {
      const config = clone(CONFIG);
      mutate(config);
      expect(validateConfig(config).join(' ')).toMatch(expected);
    }
  });
});

describe('repository verification (tasks 1.1-1.3, 2.2)', () => {
  it('passes verify on the real repository', () => {
    const report = verifyUptimeSlaReporting({
      config: CONFIG,
      root: ROOT,
      now: NOW,
    });
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.errors).toEqual([]);
    expect(report.checks).toMatchObject({
      config: true,
      providerDecision: true,
      workflow: true,
      uptimeDefinition: true,
      uptimeDocumentation: true,
      documentation: true,
      traceability: true,
      pipeline: true,
      notInDeploy: true,
      aggregator: true,
      sampleTraffic: true,
      sampleWatchdog: true,
    });
  });

  it('fails closed when required files or pipeline mark are missing', () => {
    const dir = tmpDir();
    const missing = verifyUptimeSlaReporting({
      config: CONFIG,
      root: dir,
      now: NOW,
    });
    expect(missing.verdict).toBe('FAIL');
    expect(missing.checks.workflow).toBe(false);
    expect(missing.checks.documentation).toBe(false);
    expect(missing.checks.traceability).toBe(false);
    expect(missing.checks.pipeline).toBe(false);
    expect(missing.checks.notInDeploy).toBe(false);
    expect(missing.checks.sampleTraffic).toBe(false);
    expect(missing.checks.sampleWatchdog).toBe(false);

    const badConfig = clone(CONFIG);
    badConfig.provider.selected = 'better-stack';
    const bad = verifyUptimeSlaReporting({
      config: badConfig,
      root: ROOT,
      now: NOW,
    });
    expect(bad.verdict).toBe('FAIL');
    expect(bad.checks.config).toBe(false);
    expect(bad.checks.providerDecision).toBe(false);

    expect(
      verifyUptimeSlaReporting({ config: CONFIG, root: ROOT, now: 'bad' })
        .verdict
    ).toBe('FAIL');
  });

  it('fails when deploy.yml defines an uptime job or pipeline mark is absent', () => {
    const overrides = {
      '.github/workflows/deploy.yml':
        'jobs:\n  cd-stage11-uptime-sla-reporting:\n    runs-on: ubuntu-latest\n',
      'docs/ci-cd/ci-cd-pipeline-empresarial.md': 'no mark here',
    };
    const report = verifyUptimeSlaReporting({
      config: CONFIG,
      root: ROOT,
      now: NOW,
      overrides,
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.checks.notInDeploy).toBe(false);
    expect(report.checks.pipeline).toBe(false);
  });

  it('fails when the workflow heartbeat or doc details are missing', () => {
    const workflow = fs.readFileSync(
      path.join(ROOT, CONFIG.workflow.path),
      'utf8'
    );
    const report = verifyUptimeSlaReporting({
      config: CONFIG,
      root: ROOT,
      now: NOW,
      overrides: {
        [CONFIG.workflow.path]: workflow.replace(
          'Heartbeat watchdog (Healthchecks.io)',
          'Removed step'
        ),
        [CONFIG.docs.doc]: 'doc without ToS or heartbeat details',
      },
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.checks.workflow).toBe(false);
    expect(report.checks.documentation).toBe(false);
    expect(report.checks.uptimeDocumentation).toBe(false);
  });
});

describe('CLI and documentation', () => {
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

  it('verify writes a PASS report and exits 0', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'verify.json');
    const result = runCli(['verify', '--now', NOW.toISOString(), '--out', out]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/PASS/);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
  });

  it('uptime writes a PASS report for the sample and exits 0', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'uptime.json');
    const result = runCli([
      'uptime',
      '--input',
      TRAFFIC_PATH,
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/PASS/);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(UPTIME_REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.uptimePercent).toBe(99.95);
    expect(report.meetsTarget).toBe(true);
  });

  it('watchdog writes a DOWN alert report for the sample and exits 0', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'watchdog.json');
    const result = runCli([
      'watchdog',
      '--input',
      WATCHDOG_PATH,
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/PASS/);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(WATCHDOG_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.status).toBe('DOWN');
    expect(report.alert).toBe(true);
  });

  it('exits 1 on FAIL and 2 on bad args/files', () => {
    const dir = tmpDir();
    const badTraffic = path.join(dir, 'bad-traffic.json');
    fs.writeFileSync(
      badTraffic,
      JSON.stringify(traffic({ badRequests: 2000000 }))
    );
    expect(
      runCli([
        'uptime',
        '--input',
        badTraffic,
        '--now',
        NOW.toISOString(),
        '--out',
        path.join(dir, 'out1.json'),
      ]).status
    ).toBe(1);
    expect(
      runCli([
        'uptime',
        '--input',
        path.join(dir, 'missing.json'),
        '--out',
        path.join(dir, 'out2.json'),
      ]).status
    ).toBe(2);
    expect(runCli(['uptime']).status).toBe(2);

    const badWatchdog = path.join(dir, 'bad-watchdog.json');
    fs.writeFileSync(
      badWatchdog,
      JSON.stringify(watchdog({ expectedCron: '0 * * * *' }))
    );
    expect(
      runCli([
        'watchdog',
        '--input',
        badWatchdog,
        '--now',
        NOW.toISOString(),
        '--out',
        path.join(dir, 'out3.json'),
      ]).status
    ).toBe(1);
    expect(
      runCli([
        'watchdog',
        '--input',
        path.join(dir, 'missing.json'),
        '--out',
        path.join(dir, 'out4.json'),
      ]).status
    ).toBe(2);
    expect(runCli(['watchdog']).status).toBe(2);
    expect(
      runCli([
        'watchdog',
        '--input',
        WATCHDOG_PATH,
        '--now',
        'bad',
        '--out',
        path.join(dir, 'out5.json'),
      ]).status
    ).toBe(2);
    expect(runCli(['unknown']).status).toBe(2);
  });

  it('documents the uptime SLA reporting and marks the pipeline box as existing', () => {
    const doc = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'stage11-uptime-sla-reporting.md'),
      'utf8'
    );
    expect(doc).toMatch(/ADVISORY/);
    expect(doc).toMatch(/Healthchecks\.io/);
    expect(doc).toMatch(/Hobbyist/);
    expect(doc).toMatch(/ToS/);
    expect(doc).toMatch(/99\.9%/);
    expect(doc).toMatch(/ALB/);
    expect(doc).toMatch(/Prometheus/);
    expect(doc).toMatch(/no se ejecut/i);
    const pipeline = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'ci-cd-pipeline-empresarial.md'),
      'utf8'
    );
    expect(pipeline).toContain(PIPELINE_MARK);
  });
});
