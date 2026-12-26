import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_CONFIG_PATH,
  DEFAULT_GRACE_MINUTES,
  EVALUATION_KIND,
  FREE_CHECK_CAP,
  HOSTED_API_BASE_URL,
  PIPELINE_MARK,
  PLAN_KIND,
  PROVISION_KIND,
  REPORT_KIND,
  buildProvisionPlan,
  cronPeriodMinutes,
  evaluateMissingPing,
  expectedSecretName,
  extractCronExpressions,
  normalizeBaseUrl,
  provisionChecks,
  scanScheduledWorkflows,
  validateConfig,
  verifyDeadManSwitch,
  workflowSuffix,
} from './dead-man-switch.mjs';

const WORKFLOWS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '.github',
  'workflows'
);

const scheduledWorkflows = fs
  .readdirSync(WORKFLOWS_DIR)
  .filter((file) => file.endsWith('.yml'))
  .map((file) => ({
    file,
    text: fs.readFileSync(path.join(WORKFLOWS_DIR, file), 'utf8'),
  }))
  .filter(({ text }) => /^\s+schedule:\s*$/m.test(text));

const jobIds = (text) => {
  const jobsIndex = text.indexOf('\njobs:');
  if (jobsIndex === -1) return [];
  return (text.slice(jobsIndex).match(/^ {2}[a-z0-9][a-z0-9-]*:$/gm) || []).map(
    (line) => line.trim().replace(/:$/, '')
  );
};

const deadManBlock = (text) => {
  const match = text.match(/^\s{2}dead-man-ping:.*$/m);
  if (!match) return null;
  return text.slice(match.index);
};

const expectedSuffix = (file) =>
  file
    .replace(/\.yml$/, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_');

describe('dead-man heartbeat coverage (ci-stage11-dead-man-switch)', () => {
  it('finds the scheduled workflows in the repo', () => {
    expect(scheduledWorkflows.length).toBeGreaterThanOrEqual(20);
  });

  it('every scheduled workflow pings the heartbeat on completion', () => {
    const missing = scheduledWorkflows
      .filter(
        ({ text }) =>
          !text.includes('Heartbeat watchdog (Healthchecks.io)') &&
          deadManBlock(text) === null
      )
      .map(({ file }) => file);
    expect(missing).toEqual([]);
  });

  it.each(
    fs
      .readdirSync(WORKFLOWS_DIR)
      .filter((file) => file.endsWith('.yml'))
      .map((file) => ({
        file,
        text: fs.readFileSync(path.join(WORKFLOWS_DIR, file), 'utf8'),
      }))
      .filter(({ text }) => deadManBlock(text) !== null)
  )(
    '$file ping job waits for all jobs and only runs on schedule',
    ({ file, text }) => {
      const block = deadManBlock(text);
      const ids = jobIds(text);
      expect(ids).toContain('dead-man-ping');

      // ADR-002: ping al completar, solo en corridas programadas (un cron
      // desactivado no debe enmascararse con pings de otros triggers).
      expect(block).toContain(
        "if: always() && github.event_name == 'schedule'"
      );
      expect(block).toMatch(/^\s+needs:\s*\[[\s\S]*?\]\s*$/m);
      expect(block).toContain('runs-on: ubuntu-latest');
      expect(block).toContain('curl -fsS --retry 3 --max-time 10');

      // Un check por workflow: el sufijo del secret deriva del nombre de
      // fichero (provisión task 1.2).
      const suffix = block.match(/secrets\.HEALTHCHECKS_PING_URL_([A-Z0-9_]+)/);
      expect(suffix?.[1], `${file}: secret suffix`).toBe(expectedSuffix(file));

      // El ping espera a TODOS los demás jobs del workflow.
      const needs = block
        .match(/^\s+needs:\s*\[([\s\S]*?)\]\s*$/m)[1]
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean);
      const others = ids.filter((id) => id !== 'dead-man-ping');
      expect(needs.sort()).toEqual([...others].sort());
    }
  );
});

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..'
);
const CLI = path.join(ROOT, 'scripts', 'ci', 'dead-man-switch.mjs');
const CONFIG = JSON.parse(
  fs.readFileSync(path.join(ROOT, DEFAULT_CONFIG_PATH), 'utf8')
);
const SAMPLE_PING_PATH = path.join(ROOT, CONFIG.verification.samplePing);
const SAMPLE_PING = JSON.parse(fs.readFileSync(SAMPLE_PING_PATH, 'utf8'));
const EVAL_NOW = '2026-12-22T00:00:00.000Z';

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dead-man-switch-'));
  createdDirs.push(dir);
  return dir;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function sampleCheck(index) {
  return {
    name: `project-one-wf-${index}`,
    slug: `project-one-wf-${index}`,
    workflow: `wf-${index}.yml`,
    secretName: `HEALTHCHECKS_PING_URL_WF_${index}`,
    cron: '0 3 * * *',
    periodMinutes: 1440,
    graceMinutes: 900,
    graceSeconds: 54000,
    tags: 'project-one,stage11,dead-man-switch',
  };
}

describe('dead-man switch config and naming', () => {
  it('validates the config SSOT and rejects invalid changes', () => {
    expect(validateConfig(CONFIG)).toEqual([]);
    expect(CONFIG.change).toBe('ci-stage11-dead-man-switch');
    expect(CONFIG.verdict).toBe('BLOCKING');
    expect(CONFIG.provider.selected).toBe('healthchecks.io');
    expect(CONFIG.provider.plan).toBe('Hobbyist');
    expect(CONFIG.provider.freeChecks).toBe(FREE_CHECK_CAP);
    expect(CONFIG.provider.managementApiBaseUrl).toBe(HOSTED_API_BASE_URL);
    expect(CONFIG.provider.secretPrefix).toBe('HEALTHCHECKS_PING_URL_');
    expect(CONFIG.provider.graceMinutes).toBe(DEFAULT_GRACE_MINUTES);
    expect(CONFIG.provider.graceMinutes).toBeGreaterThan(
      CONFIG.provider.maxCronDelayMinutes
    );
    expect(CONFIG.provider.provisioning.capFinding).toMatch(/30 workflows/);
    const cases = [
      [(c) => (c.verdict = 'ADVISORY'), /verdict/],
      [(c) => (c.provider.selected = 'better-stack'), /provider\.selected/],
      [(c) => (c.provider.plan = 'Free'), /provider\.plan/],
      [(c) => (c.provider.freeChecks = 10), /freeChecks/],
      [(c) => (c.provider.secretPrefix = 'PING_'), /secretPrefix/],
      [
        (c) => {
          c.provider.graceMinutes = 840;
        },
        /graceMinutes/,
      ],
      [(c) => (c.provider.tos.result = 'unknown'), /tos\.result/],
      [
        (c) => (c.provider.managementApiBaseUrl = 'https://other.example'),
        /managementApiBaseUrl/,
      ],
      [(c) => (c.provider.selfHostable = false), /selfHostable/],
      [(c) => delete c.provider.provisioning.capFinding, /capFinding/],
      [
        (c) => (c.provider.provisioning.status = 'done'),
        /provisioning\.status/,
      ],
      [(c) => (c.workflows.heartbeatJob = 'other'), /workflows/],
      [(c) => (c.verification.script = 'other.mjs'), /verification/],
      [(c) => (c.aggregator.included = true), /aggregator/],
    ];
    for (const [mutate, expected] of cases) {
      const config = clone(CONFIG);
      mutate(config);
      expect(validateConfig(config).join(' ')).toMatch(expected);
    }
    expect(validateConfig(null).join(' ')).toMatch(/object/);
  });

  it('derives workflow suffixes and secrets (paired workflow uses shared secret)', () => {
    expect(workflowSuffix('trivy-digest-daily.yml')).toBe('TRIVY_DIGEST_DAILY');
    expect(workflowSuffix('stage7-e2e-regression-nightly.yml')).toBe(
      'STAGE7_E2E_REGRESSION_NIGHTLY'
    );
    expect(expectedSecretName('trivy-digest-daily.yml', CONFIG)).toBe(
      'HEALTHCHECKS_PING_URL_TRIVY_DIGEST_DAILY'
    );
    expect(expectedSecretName('synthetic-monitoring.yml', CONFIG)).toBe(
      'HEALTHCHECKS_PING_URL'
    );
  });

  it('extracts cron expressions and computes periods', () => {
    const text = [
      "    # - cron: '10 0 * * *' (commented)",
      "    - cron: '0 */6 * * *'",
      '    - cron: "30 4 1 * *"',
    ].join('\n');
    expect(extractCronExpressions(text)).toEqual(['0 */6 * * *', '30 4 1 * *']);
    expect(cronPeriodMinutes('0 3 * * *')).toBe(1440);
    expect(cronPeriodMinutes('0 */6 * * *')).toBe(360);
    expect(cronPeriodMinutes('0 7 * * 0')).toBe(10080);
    expect(cronPeriodMinutes('0 4 1 * *')).toBe(43200);
    expect(cronPeriodMinutes('0 * * * *')).toBe(60);
    expect(() => cronPeriodMinutes('invalid')).toThrow('cron inválido');
    expect(() => cronPeriodMinutes('0 25 * * *')).toThrow();
  });
});

describe('dead-man switch plan and provisioning (task 1.2)', () => {
  it('plans one check per scheduled workflow and reports the free-cap finding', () => {
    const entries = scanScheduledWorkflows({
      workflowsDir: CONFIG.workflows.dir,
      root: ROOT,
      config: CONFIG,
    });
    const plan = buildProvisionPlan({ config: CONFIG, root: ROOT });
    expect(plan.kind).toBe(PLAN_KIND);
    expect(entries.length).toBe(30);
    expect(plan.scheduledCount).toBe(30);
    expect(plan.freeCheckCap).toBe(20);
    expect(plan.withinFreeCap).toBe(false);
    expect(plan.overflow).toBe(10);
    expect(plan.missingHeartbeat).toEqual([]);
    expect(plan.invalidHeartbeats).toEqual([]);
    expect(plan.invalidCrons).toEqual([]);
    const trivy = plan.checks.find(
      (check) => check.workflow === 'trivy-digest-daily.yml'
    );
    expect(trivy).toMatchObject({
      name: 'project-one-trivy-digest-daily',
      slug: 'project-one-trivy-digest-daily',
      secretName: 'HEALTHCHECKS_PING_URL_TRIVY_DIGEST_DAILY',
      cron: '0 3 * * *',
      periodMinutes: 1440,
      graceMinutes: 900,
      graceSeconds: 54000,
      heartbeatReady: true,
    });
    const synthetic = plan.checks.find(
      (check) => check.workflow === 'synthetic-monitoring.yml'
    );
    expect(synthetic.secretName).toBe('HEALTHCHECKS_PING_URL');
    expect(synthetic.heartbeatReady).toBe(true);
  });

  it('dry-run does not call the API or need an API key', async () => {
    const fetchImpl = vi.fn();
    const outcome = await provisionChecks({
      checks: [sampleCheck(0), sampleCheck(1)],
      apply: false,
      fetchImpl,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(outcome.report.kind).toBe(PROVISION_KIND);
    expect(outcome.report.mode).toBe('dry-run');
    expect(outcome.report.baseUrl).toBe(normalizeBaseUrl(HOSTED_API_BASE_URL));
    expect(outcome.report.total).toBe(2);
    expect(outcome.report.planned).toHaveLength(2);
    expect(outcome.report.created).toEqual([]);
    expect(outcome.secrets).toEqual([]);
  });

  it('apply requires an API key (fail-closed)', async () => {
    await expect(
      provisionChecks({ checks: [sampleCheck(0)], apply: true })
    ).rejects.toThrow('HEALTHCHECKS_API_KEY requerido');
  });

  it('apply refuses the hosted endpoint above the free cap (fail-closed)', async () => {
    const checks = Array.from({ length: 21 }, (_, index) => sampleCheck(index));
    const fetchImpl = vi.fn();
    await expect(
      provisionChecks({
        checks,
        apiKey: 'key',
        apply: true,
        fetchImpl,
      })
    ).rejects.toThrow(/cap del plan gratuito excedido/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('allows self-host base URL above the hosted cap', async () => {
    const checks = Array.from({ length: 21 }, (_, index) => sampleCheck(index));
    const fetchImpl = vi.fn(async (url, init) => {
      if (init?.method === 'GET') {
        return { ok: true, status: 200, json: async () => ({ checks: [] }) };
      }
      const body = JSON.parse(init.body);
      return {
        ok: true,
        status: 201,
        json: async () => ({
          ping_url: `https://hc.internal.example/ping/${body.name}`,
        }),
      };
    });
    const outcome = await provisionChecks({
      checks,
      apiKey: 'key',
      baseUrl: 'https://hc.internal.example/api/v3/',
      apply: true,
      fetchImpl,
    });
    expect(outcome.report.baseUrl).toBe('https://hc.internal.example/api/v3');
    expect(outcome.report.created).toHaveLength(21);
    expect(outcome.secrets).toHaveLength(21);
    expect(fetchImpl).toHaveBeenCalledTimes(22);
    expect(
      fetchImpl.mock.calls.some(
        ([url]) => url === 'https://hc.internal.example/api/v3/checks/'
      )
    ).toBe(true);
  });

  it('apply reuses existing checks, creates missing ones and never exposes ping URLs in the report', async () => {
    const fetchImpl = vi.fn(async (url, init) => {
      if (init?.method === 'GET') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            checks: [{ name: 'project-one-wf-0' }],
          }),
        };
      }
      expect(init.headers['X-Api-Key']).toBe('key');
      const body = JSON.parse(init.body);
      return {
        ok: true,
        status: 201,
        json: async () => ({
          ping_url: `https://hc-ping.com/secret-${body.name}`,
        }),
      };
    });
    const outcome = await provisionChecks({
      checks: [sampleCheck(0), sampleCheck(1)],
      apiKey: 'key',
      apply: true,
      fetchImpl,
    });
    expect(outcome.report.mode).toBe('apply');
    expect(outcome.report.existing).toEqual([
      {
        name: 'project-one-wf-0',
        secretName: 'HEALTHCHECKS_PING_URL_WF_0',
        workflow: 'wf-0.yml',
      },
    ]);
    expect(outcome.report.created).toEqual([
      {
        name: 'project-one-wf-1',
        secretName: 'HEALTHCHECKS_PING_URL_WF_1',
        workflow: 'wf-1.yml',
      },
    ]);
    expect(outcome.secrets).toEqual([
      {
        secretName: 'HEALTHCHECKS_PING_URL_WF_1',
        pingUrl: 'https://hc-ping.com/secret-project-one-wf-1',
      },
    ]);
    expect(JSON.stringify(outcome.report)).not.toContain('hc-ping.com');
    expect(JSON.stringify(outcome.report)).not.toContain('pingUrl');
    expect(JSON.stringify(outcome.report)).not.toContain('secret-project-one');
    const postCall = fetchImpl.mock.calls.find(
      ([, init]) => init?.method === 'POST'
    );
    expect(JSON.parse(postCall[1].body)).toMatchObject({
      name: 'project-one-wf-1',
      slug: 'project-one-wf-1',
      schedule: '0 3 * * *',
      grace: 54000,
    });
  });

  it('fails closed on API errors or missing ping_url', async () => {
    await expect(
      provisionChecks({
        checks: [sampleCheck(0)],
        apiKey: 'key',
        apply: true,
        fetchImpl: vi.fn(async () => ({
          ok: false,
          status: 403,
          json: async () => ({}),
        })),
      })
    ).rejects.toThrow('HTTP 403');
    await expect(
      provisionChecks({
        checks: [sampleCheck(0)],
        apiKey: 'key',
        apply: true,
        fetchImpl: vi.fn(async (url, init) => {
          if (init?.method === 'GET') {
            return {
              ok: true,
              status: 200,
              json: async () => ({ checks: [] }),
            };
          }
          return { ok: true, status: 201, json: async () => ({}) };
        }),
      })
    ).rejects.toThrow('sin ping_url');
    await expect(
      provisionChecks({
        checks: [sampleCheck(0)],
        apiKey: 'key',
        apply: true,
        fetchImpl: vi.fn(async (url, init) => {
          if (init?.method === 'GET') {
            return {
              ok: true,
              status: 200,
              json: async () => ({ checks: [] }),
            };
          }
          return {
            ok: false,
            status: 500,
            json: async () => ({}),
          };
        }),
      })
    ).rejects.toThrow('HTTP 500');
    expect(() => normalizeBaseUrl(null)).not.toThrow();
  });
});

describe('dead-man switch missed-ping evaluation (task 1.4)', () => {
  it('evaluates the sample missed ping as DOWN with alert', () => {
    const result = evaluateMissingPing({
      config: CONFIG,
      input: SAMPLE_PING,
      now: EVAL_NOW,
    });
    expect(result.kind).toBe(EVALUATION_KIND);
    expect(result.verdict).toBe('PASS');
    expect(result.status).toBe('DOWN');
    expect(result.late).toBe(true);
    expect(result.alert).toBe(true);
    expect(result.periodMinutes).toBe(1440);
    expect(result.graceMinutes).toBe(900);
    expect(result.elapsedMinutes).toBe(2700);
    expect(result.dueAt).toBe('2026-12-21T03:00:00.000Z');
    expect(result.alertAt).toBe('2026-12-21T18:00:00.000Z');
    expect(result.errors).toEqual([]);
  });

  it('distinguishes UP and LATE without alerting', () => {
    const late = evaluateMissingPing({
      config: CONFIG,
      input: SAMPLE_PING,
      now: '2026-12-21T10:00:00Z',
    });
    expect(late.status).toBe('LATE');
    expect(late.late).toBe(true);
    expect(late.alert).toBe(false);
    const up = evaluateMissingPing({
      config: CONFIG,
      input: SAMPLE_PING,
      now: '2026-12-20T20:00:00Z',
    });
    expect(up.status).toBe('UP');
    expect(up.late).toBe(false);
    expect(up.alert).toBe(false);
  });

  it('uses config grace by default and rejects invalid inputs', () => {
    const input = clone(SAMPLE_PING);
    delete input.graceMinutes;
    const result = evaluateMissingPing({
      config: CONFIG,
      input,
      now: EVAL_NOW,
    });
    expect(result.verdict).toBe('PASS');
    expect(result.graceMinutes).toBe(DEFAULT_GRACE_MINUTES);
    const cases = [
      [{ lastPingAt: 'bad' }, /lastPingAt/],
      [{ lastPingAt: '2026-12-23T00:00:00Z' }, /future/],
      [{ cron: '0 * * *' }, /cron/],
      [{ graceMinutes: 840 }, /must exceed maxCronDelayMinutes/],
      [{ graceMinutes: 0 }, /graceMinutes must be a positive/],
    ];
    for (const [overrides, expected] of cases) {
      const bad = { ...clone(SAMPLE_PING), ...overrides };
      const evaluated = evaluateMissingPing({
        config: CONFIG,
        input: bad,
        now: EVAL_NOW,
      });
      expect(evaluated.verdict).toBe('FAIL');
      expect(evaluated.alert).toBe(false);
      expect(evaluated.errors.join(' ')).toMatch(expected);
    }
    expect(
      evaluateMissingPing({ config: CONFIG, input: null, now: EVAL_NOW })
        .verdict
    ).toBe('FAIL');
    expect(
      evaluateMissingPing({
        config: CONFIG,
        input: SAMPLE_PING,
        now: 'bad',
      }).verdict
    ).toBe('FAIL');
  });
});

describe('dead-man switch repository verification', () => {
  it('passes verify on the real repository', () => {
    const report = verifyDeadManSwitch({
      config: CONFIG,
      root: ROOT,
      now: EVAL_NOW,
    });
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.errors).toEqual([]);
    expect(report.checks).toEqual({
      config: true,
      workflowCoverage: true,
      heartbeatValidity: true,
      grace: true,
      documentation: true,
      traceability: true,
      pipeline: true,
      notInDeploy: true,
      aggregator: true,
      samplePing: true,
    });
    expect(report.details.scheduledWorkflows).toBe(30);
    expect(report.details.missingHeartbeat).toEqual([]);
    expect(report.details.invalidHeartbeats).toEqual([]);
    expect(report.details.secretMismatches).toEqual([]);
    expect(report.details.cap).toEqual({
      scheduled: 30,
      freeCheckCap: 20,
      withinFreeCap: false,
      overflow: 10,
    });
  });

  it('fails closed when files are missing', () => {
    const dir = tmpDir();
    const report = verifyDeadManSwitch({
      config: CONFIG,
      root: dir,
      now: EVAL_NOW,
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.checks.workflowCoverage).toBe(false);
    expect(report.checks.documentation).toBe(false);
    expect(report.checks.traceability).toBe(false);
    expect(report.checks.pipeline).toBe(false);
    expect(report.checks.notInDeploy).toBe(false);
    expect(report.checks.samplePing).toBe(false);
  });

  it('detects a scheduled workflow without heartbeat or with an invalid heartbeat', () => {
    const dir = tmpDir();
    const workflowsDir = path.join(dir, '.github', 'workflows');
    fs.mkdirSync(workflowsDir, { recursive: true });
    fs.writeFileSync(
      path.join(workflowsDir, 'missing.yml'),
      "name: missing\non:\n  schedule:\n    - cron: '0 0 * * *'\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo hi\n"
    );
    fs.writeFileSync(
      path.join(workflowsDir, 'invalid.yml'),
      [
        'name: invalid',
        'on:',
        '  schedule:',
        "    - cron: '0 0 * * *'",
        'jobs:',
        '  build:',
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - run: echo hi',
        '  dead-man-ping:',
        "    if: always() && github.event_name == 'workflow_dispatch'",
        '    needs: [build]',
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - name: Dead-man heartbeat (Healthchecks.io)',
        '        env:',
        '          HEALTHCHECKS_PING_URL: ${{ secrets.HEALTHCHECKS_PING_URL_INVALID }}',
        '        run: curl -fsS --retry 3 --max-time 10 "${HEALTHCHECKS_PING_URL}"',
        '',
      ].join('\n')
    );
    const report = verifyDeadManSwitch({
      config: CONFIG,
      root: dir,
      now: EVAL_NOW,
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.details.scheduledWorkflows).toBe(2);
    expect(report.details.missingHeartbeat).toEqual(['missing.yml']);
    expect(report.details.invalidHeartbeats).toEqual(['invalid.yml']);
    expect(report.checks.workflowCoverage).toBe(false);
    expect(report.checks.heartbeatValidity).toBe(false);
  });

  it('fails when pipeline mark, deploy exclusion or docs are tampered', () => {
    const report = verifyDeadManSwitch({
      config: CONFIG,
      root: ROOT,
      now: EVAL_NOW,
      overrides: {
        'docs/ci-cd/ci-cd-pipeline-empresarial.md': 'no mark here',
        '.github/workflows/deploy.yml':
          'jobs:\n  dead-man-switch:\n    runs-on: ubuntu-latest\n',
        [CONFIG.docs.doc]: 'doc without heartbeat details',
        [CONFIG.verification.samplePing]: JSON.stringify({
          ...SAMPLE_PING,
          lastPingAt: '2026-12-22T00:00:00Z',
        }),
      },
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.checks.pipeline).toBe(false);
    expect(report.checks.notInDeploy).toBe(false);
    expect(report.checks.documentation).toBe(false);
    expect(report.checks.samplePing).toBe(false);
  });
});

describe('dead-man switch CLI', () => {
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

  it('plan writes a PASS plan and exits 0', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'plan.json');
    const result = runCli(['plan', '--out', out]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/30 scheduled workflows/);
    const plan = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(plan.kind).toBe(PLAN_KIND);
    expect(plan.scheduledCount).toBe(30);
    expect(plan.withinFreeCap).toBe(false);
  });

  it('evaluate writes a DOWN alert report for the sample and exits 0', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'evaluate.json');
    const result = runCli([
      'evaluate',
      '--input',
      SAMPLE_PING_PATH,
      '--now',
      EVAL_NOW,
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/DOWN alert=true/);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(EVALUATION_KIND);
    expect(report.status).toBe('DOWN');
    expect(report.alert).toBe(true);
  });

  it('verify writes a PASS report and exits 0', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'verify.json');
    const result = runCli(['verify', '--now', EVAL_NOW, '--out', out]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/PASS/);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
  });

  it('provision dry-run prints JSON and exits 0 without an API key', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'provision.json');
    const result = runCli(['provision', '--out', out]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report.kind).toBe(PROVISION_KIND);
    expect(report.mode).toBe('dry-run');
    expect(report.total).toBe(30);
  });

  it('exits 1 on guards/FAIL and 2 on bad args/files', () => {
    const dir = tmpDir();
    expect(runCli(['provision', '--apply']).status).toBe(1);
    const badPing = path.join(dir, 'bad-ping.json');
    fs.writeFileSync(
      badPing,
      JSON.stringify({ ...SAMPLE_PING, graceMinutes: 840 })
    );
    expect(
      runCli([
        'evaluate',
        '--input',
        badPing,
        '--now',
        EVAL_NOW,
        '--out',
        path.join(dir, 'bad.json'),
      ]).status
    ).toBe(1);
    expect(runCli(['evaluate']).status).toBe(2);
    expect(
      runCli([
        'evaluate',
        '--input',
        path.join(dir, 'missing.json'),
        '--out',
        path.join(dir, 'missing-out.json'),
      ]).status
    ).toBe(2);
    expect(
      runCli(['plan', '--config', path.join(dir, 'missing.json')]).status
    ).toBe(2);
    expect(runCli(['verify', '--now', 'bad']).status).toBe(2);
    expect(runCli(['unknown']).status).toBe(2);
  });
});

describe('dead-man switch documentation and pipeline mark', () => {
  it('documents the provider, cap finding, ADR-002 and pending provisioning', () => {
    const doc = fs.readFileSync(path.join(ROOT, CONFIG.docs.doc), 'utf8');
    expect(doc).toMatch(/BLOCKING/);
    expect(doc).toMatch(/Healthchecks\.io/);
    expect(doc).toMatch(/Hobbyist/);
    expect(doc).toMatch(/20 checks/);
    expect(doc).toMatch(/30 workflows/);
    expect(doc).toMatch(/self-host/i);
    expect(doc).toMatch(/ADR-002/);
    expect(doc).toMatch(/al completar/i);
    expect(doc).toMatch(/HEALTHCHECKS_PING_URL_/);
    expect(doc).toMatch(/credencial/i);
    expect(doc).toMatch(/ToS/);
    expect(doc).toMatch(/pendiente/i);
    const pipeline = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'ci-cd-pipeline-empresarial.md'),
      'utf8'
    );
    expect(pipeline).toContain(PIPELINE_MARK);
  });
});
