import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  ACTION_KIND,
  MAX_TIMEOUT_SECONDS,
  MIN_TIMEOUT_SECONDS,
  PRECONDITION_KIND,
  REPORT_KIND,
  RESULT_KIND,
  TRAFFIC_HEADER,
  TRAFFIC_USER_AGENT,
  evaluateFailureAction,
  evaluateIdentity,
  evaluatePlaywrightConfig,
  evaluatePrecondition,
  evaluateResult,
  evaluateSpecGuard,
  evaluateTimeout,
  evaluateTrafficMarker,
  executeFailureAction,
  findWriteActions,
  parseJunit,
  stripComments,
} from './stage10-production-smoke.mjs';

const CLI = fileURLToPath(
  new URL('./stage10-production-smoke.mjs', import.meta.url)
);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const deploy = parse(
  fs.readFileSync(path.join(ROOT, '.github/workflows/deploy.yml'), 'utf8')
);
const configText = fs.readFileSync(
  path.join(ROOT, 'e2e/playwright.smoke-prod.config.js'),
  'utf8'
);
const specPath = path.join(ROOT, 'e2e/tests/production-smoke.spec.js');
const specText = fs.readFileSync(specPath, 'utf8');

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempDir(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'production-smoke-'));
  createdDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    const target = path.join(dir, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  return dir;
}

function runCli(args, env = {}) {
  try {
    const stdout = execFileSync(process.execPath, [CLI, ...args], {
      cwd: ROOT,
      stdio: 'pipe',
      env: {
        ...process.env,
        NEEDS: '',
        SMOKE_PROD_EMAIL: '',
        SMOKE_PROD_PASSWORD: '',
        E2E_ADMIN_EMAIL: '',
        STAGE10_CDN_REPORT: '',
        STAGE10_ROLLOUT_WEIGHT: '',
        STAGE10_ROLLBACK_EXECUTE: '',
        GITHUB_RUN_ID: '123',
        ...env,
      },
    });
    return { code: 0, output: stdout.toString() };
  } catch (error) {
    return {
      code: error.status,
      output: `${error.stdout?.toString() ?? ''}${error.stderr?.toString() ?? ''}`,
    };
  }
}

describe('guard estatico anti-escritura (task 1.3, D2, tasks 2.1/2.2)', () => {
  it('strips comments before scanning', () => {
    expect(stripComments('// create order\nconst x = 1;')).not.toContain(
      'create'
    );
    expect(stripComments('/* persist */ code()')).not.toContain('persist');
    expect(stripComments('http://example.com')).toContain('http');
  });

  it('accepts the read-only @smoke-prod spec (task 2.1)', () => {
    const result = evaluateSpecGuard({
      files: [
        { path: 'e2e/tests/production-smoke.spec.js', content: specText },
      ],
    });
    expect(result.kind).toBe(REPORT_KIND);
    expect(result.verdict).toBe('PASS');
    expect(result.errors).toEqual([]);
    expect(result.specs).toHaveLength(1);
    expect(result.specs[0].path).toContain('production-smoke.spec.js');
  });

  it('fails when a @smoke-prod spec contains a write action (task 2.2)', () => {
    const spec = `
      test('writes @smoke-prod', async ({ request }) => {
        await request.post('/api/orders', { data: {} });
      });
    `;
    expect(findWriteActions(spec).map((m) => m.pattern)).toContain(
      'request-write-call'
    );
    const result = evaluateSpecGuard({
      files: [{ path: 'e2e/tests/bad.spec.js', content: spec }],
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('accion de escritura');
  });

  it('detects domain write verbs (create, persist, charge, notify) and HTTP methods', () => {
    for (const source of [
      'await createOrder();',
      'await page.evaluate(() => persist());',
      'await chargeCard();',
      'await notifyCustomer();',
      "fetch('/api', { method: 'POST' });",
    ]) {
      expect(findWriteActions(source).length).toBeGreaterThan(0);
    }
  });

  it('ignores specs without the @smoke-prod tag', () => {
    const result = evaluateSpecGuard({
      files: [
        {
          path: 'e2e/tests/production-smoke.spec.js',
          content: specText,
        },
        {
          path: 'e2e/tests/users-crud.spec.js',
          content: "test('create user @smoke', () => createUser());",
        },
      ],
    });
    expect(result.verdict).toBe('PASS');
    expect(result.specs).toHaveLength(1);
    expect(result.specs[0].path).toContain('production-smoke.spec.js');
  });

  it('fails closed when no @smoke-prod spec exists', () => {
    const result = evaluateSpecGuard({ files: [] });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('sin specs @smoke-prod');
  });
});

describe('config Playwright (task 1.2, 1.5, D4, D6, D7)', () => {
  it('validates grep, retries 0, trace retain-on-failure, JUnit, fail-fast and marker', () => {
    const result = evaluatePlaywrightConfig({ configText });
    expect(result.verdict).toBe('PASS');
    expect(result.checks.every(([, ok]) => ok)).toBe(true);
  });

  it('fails when retries are not zero or trace is wrong', () => {
    const bad = configText.replace('retries: 0', 'retries: 2');
    const result = evaluatePlaywrightConfig({ configText: bad });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('retries: 0');
  });

  it('enforces the 2-5 minute total timeout range', () => {
    expect(MIN_TIMEOUT_SECONDS).toBe(120);
    expect(MAX_TIMEOUT_SECONDS).toBe(300);
    expect(evaluateTimeout({ timeoutSeconds: 180 }).verdict).toBe('PASS');
    expect(evaluateTimeout({ timeoutSeconds: 120 }).verdict).toBe('PASS');
    expect(evaluateTimeout({ timeoutSeconds: 300 }).verdict).toBe('PASS');
    expect(evaluateTimeout({ timeoutSeconds: 60 }).verdict).toBe('FAIL');
    expect(evaluateTimeout({ timeoutSeconds: 600 }).verdict).toBe('FAIL');
    expect(evaluateTimeout({ timeoutSeconds: 'abc' }).verdict).toBe('FAIL');
  });
});

describe('identidad read-only y trafico marcado (task 1.4, D3-D5)', () => {
  it('requires dedicated credentials and rejects the admin account', () => {
    expect(
      evaluateIdentity({
        email: 'smoke-readonly@example.com',
        password: 'secret',
        adminEmail: 'admin@gmail.com',
      }).verdict
    ).toBe('PASS');
    const missing = evaluateIdentity({});
    expect(missing.verdict).toBe('FAIL');
    expect(missing.errors.join(' ')).toContain('SMOKE_PROD_EMAIL');
    const same = evaluateIdentity({
      email: 'admin@gmail.com',
      password: 'secret',
      adminEmail: 'Admin@Gmail.com',
    });
    expect(same.verdict).toBe('FAIL');
    expect(same.errors.join(' ')).toContain('nunca usa la cuenta admin');
  });

  it('requires marked traffic header and User-Agent', () => {
    expect(
      evaluateTrafficMarker({
        headerName: TRAFFIC_HEADER,
        headerValue: 'true',
        userAgent: TRAFFIC_USER_AGENT,
      }).verdict
    ).toBe('PASS');
    const badUa = evaluateTrafficMarker({
      headerName: TRAFFIC_HEADER,
      headerValue: 'true',
      userAgent: 'Mozilla/5.0',
    });
    expect(badUa.verdict).toBe('FAIL');
    expect(badUa.errors.join(' ')).toContain('User-Agent');
    expect(
      evaluateTrafficMarker({
        headerName: 'X-Other',
        headerValue: 'true',
        userAgent: TRAFFIC_USER_AGENT,
      }).verdict
    ).toBe('FAIL');
  });
});

describe('precondicion 100% + CDN (task 1.1, D1, D11)', () => {
  const baseNeeds = {
    'cd-stage10-cdn-invalidation': { result: 'success' },
  };

  it('passes with CDN PASS at 100% rollout', () => {
    const result = evaluatePrecondition({
      needs: baseNeeds,
      cdnReport: { verdict: 'PASS' },
      rolloutWeight: 100,
    });
    expect(result.kind).toBe(PRECONDITION_KIND);
    expect(result.verdict).toBe('PASS');
    expect(result.promoted).toBe(true);
  });

  it('does not block on an advisory CDN failure (exit 0) nor on CDN N/A', () => {
    for (const verdict of ['ADVISORY', 'N/A']) {
      const result = evaluatePrecondition({
        needs: baseNeeds,
        cdnReport: { verdict },
        rolloutWeight: 100,
      });
      expect(result.verdict).toBe('PASS');
      expect(result.warnings.length).toBeGreaterThan(0);
    }
  });

  it('fails when CDN did not complete or skipped', () => {
    const result = evaluatePrecondition({
      needs: { 'cd-stage10-cdn-invalidation': { result: 'skipped' } },
      cdnReport: { verdict: 'PASS' },
      rolloutWeight: 100,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('paso CDN no completado');
  });

  it('fails when rollout is below 100%', () => {
    const result = evaluatePrecondition({
      needs: baseNeeds,
      cdnReport: { verdict: 'PASS' },
      rolloutWeight: 50,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('100%');
  });

  it('fails closed when the CDN report is missing or FAIL', () => {
    expect(
      evaluatePrecondition({
        needs: baseNeeds,
        cdnReport: null,
        rolloutWeight: 100,
      }).verdict
    ).toBe('FAIL');
    expect(
      evaluatePrecondition({
        needs: baseNeeds,
        cdnReport: { verdict: 'FAIL' },
        rolloutWeight: 100,
      }).verdict
    ).toBe('FAIL');
  });
});

describe('resultado, JUnit y flaky (task 1.6, D7, D8)', () => {
  const junitPass = `<testsuites><testsuite tests="3"><testcase classname="smoke" name="a"/><testcase classname="smoke" name="b"/><testcase classname="smoke" name="c"/></testsuite></testsuites>`;

  it('parses JUnit totals', () => {
    const parsed = parseJunit(junitPass);
    expect(parsed.totals).toEqual({
      total: 3,
      failed: 0,
      skipped: 0,
      passed: 3,
    });
  });

  it('passes only with exit success, tests present and zero failures', () => {
    const result = evaluateResult({
      exitCode: 'success',
      junitXml: junitPass,
      evidenceRef: 'evidence-stage10-production-smoke-1',
    });
    expect(result.kind).toBe(RESULT_KIND);
    expect(result.verdict).toBe('PASS');
    expect(result.evidence.ref).toBe('evidence-stage10-production-smoke-1');
  });

  it('fails when evidence is missing or tests failed', () => {
    const missing = evaluateResult({ exitCode: 'success', junitXml: '' });
    expect(missing.verdict).toBe('FAIL');
    expect(missing.errors.join(' ')).toContain('JUnit ausente');
    const failed = evaluateResult({
      exitCode: 'failure',
      junitXml:
        '<testsuite><testcase classname="smoke" name="a"><failure/></testcase></testsuite>',
    });
    expect(failed.verdict).toBe('FAIL');
    expect(failed.tests.failed).toBe(1);
  });

  it('records a flaky test as a visible warning, never silenced', () => {
    const flaky = `<testsuite>
      <testcase classname="smoke" name="a"><failure/></testcase>
      <testcase classname="smoke" name="a"/>
    </testsuite>`;
    const result = evaluateResult({ exitCode: 'success', junitXml: flaky });
    expect(result.warnings.join(' ')).toContain('test flaky');
    expect(result.warnings.join(' ')).toContain('smoke::a');
  });
});

describe('accion en fallo: rollback [FF] / roll-forward [F1] (task 1.7, D9, task 2.3)', () => {
  it('blue-green rolls back only when scaleDownDelaySeconds > smoke + CDN', () => {
    const ok = evaluateFailureAction({
      strategy: 'blue-green',
      scaleDownDelaySeconds: 300,
      smokeDurationSeconds: 180,
      cdnDurationSeconds: 60,
    });
    expect(ok.trigger).toBe('rollback');
    expect(ok.mode).toBe('FF');
    expect(ok.mechanism).toBe('blue-green');
    expect(ok.requirements.ok).toBe(true);
    const insufficient = evaluateFailureAction({
      strategy: 'blue-green',
      scaleDownDelaySeconds: 30,
      smokeDurationSeconds: 180,
      cdnDurationSeconds: 60,
    });
    expect(insufficient.trigger).toBe('roll-forward');
    expect(insufficient.mode).toBe('F1');
    expect(insufficient.reasons.join(' ')).toContain('insuficiente');
  });

  it('canary rolls back only when proven in staging', () => {
    const proven = evaluateFailureAction({
      strategy: 'canary',
      canaryRollbackProven: true,
    });
    expect(proven.trigger).toBe('rollback');
    expect(proven.mode).toBe('FF');
    expect(proven.command).toEqual([
      'kubectl',
      'argo',
      'rollouts',
      'abort',
      'project-one-server',
    ]);
    const unproven = evaluateFailureAction({
      strategy: 'canary',
      canaryRollbackProven: false,
    });
    expect(unproven.trigger).toBe('roll-forward');
    expect(unproven.mode).toBe('F1');
  });

  it('rolls forward when reverting is no longer safe', () => {
    const result = evaluateFailureAction({
      strategy: 'blue-green',
      scaleDownDelaySeconds: 300,
      rollbackSafe: false,
    });
    expect(result.trigger).toBe('roll-forward');
    expect(result.mode).toBe('F1');
    expect(result.reasons.join(' ')).toContain('roll-forward [F1]');
  });

  it('smoke failure triggers rollback [FF] (task 2.3)', () => {
    const action = evaluateFailureAction({
      strategy: 'blue-green',
      scaleDownDelaySeconds: 300,
    });
    const executed = executeFailureAction(action, {
      dryRun: true,
    });
    expect(executed.trigger).toBe('rollback');
    expect(executed.kind).toBe(ACTION_KIND);
    expect(executed.dryRun).toBe(true);
    expect(executed.executed).toBe(false);
  });

  it('executes the rollback command when not dry-run', () => {
    const calls = [];
    const action = evaluateFailureAction({
      strategy: 'canary',
      canaryRollbackProven: true,
    });
    const executed = executeFailureAction(action, {
      dryRun: false,
      exec: (command, args) => {
        calls.push([command, ...args]);
        return 'ok';
      },
    });
    expect(executed.executed).toBe(true);
    expect(executed.execution.ok).toBe(true);
    expect(calls[0]).toEqual([
      'kubectl',
      'argo',
      'rollouts',
      'abort',
      'project-one-server',
    ]);
  });
});

describe('CLI', () => {
  it('guard mode passes with the repo spec, config and credentials', () => {
    const dir = tempDir();
    const out = path.join(dir, 'guard.json');
    const result = runCli(['--mode', 'guard', '--out', out], {
      SMOKE_PROD_EMAIL: 'smoke-readonly@example.com',
      SMOKE_PROD_PASSWORD: 'secret',
      E2E_ADMIN_EMAIL: 'admin@gmail.com',
    });
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.retries).toBe(0);
    expect(report.specs.length).toBeGreaterThan(0);
  });

  it('guard mode fails on a write spec (task 2.2)', () => {
    const dir = tempDir({
      'bad.spec.js': "test('create order @smoke-prod', () => create());",
    });
    const out = path.join(dir, 'guard.json');
    const result = runCli(['--mode', 'guard', '--specs', dir, '--out', out], {
      SMOKE_PROD_EMAIL: 'smoke-readonly@example.com',
      SMOKE_PROD_PASSWORD: 'secret',
    });
    expect(result.code).toBe(1);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('FAIL');
    expect(report.errors.join(' ')).toContain('accion de escritura');
  });

  it('precondition mode passes with CDN report and 100% weight', () => {
    const dir = tempDir({
      'cdn.json': JSON.stringify({ verdict: 'ADVISORY' }),
      'needs.json': JSON.stringify({
        'cd-stage10-cdn-invalidation': { result: 'success' },
      }),
    });
    const out = path.join(dir, 'pre.json');
    const result = runCli([
      '--mode',
      'precondition',
      '--needs-file',
      path.join(dir, 'needs.json'),
      '--cdn-report',
      path.join(dir, 'cdn.json'),
      '--rollout-weight',
      '100',
      '--out',
      out,
    ]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(PRECONDITION_KIND);
    expect(report.verdict).toBe('PASS');
  });

  it('precondition mode fails when CDN skipped', () => {
    const dir = tempDir({
      'cdn.json': JSON.stringify({ verdict: 'PASS' }),
      'needs.json': JSON.stringify({
        'cd-stage10-cdn-invalidation': { result: 'skipped' },
      }),
    });
    const out = path.join(dir, 'pre.json');
    const result = runCli([
      '--mode',
      'precondition',
      '--needs-file',
      path.join(dir, 'needs.json'),
      '--cdn-report',
      path.join(dir, 'cdn.json'),
      '--out',
      out,
    ]);
    expect(result.code).toBe(1);
  });

  it('result mode writes PASS/FAIL with evidence ref', () => {
    const dir = tempDir({
      'junit.xml':
        '<testsuite><testcase classname="smoke" name="a"/></testsuite>',
    });
    const out = path.join(dir, 'result.json');
    const result = runCli([
      '--mode',
      'result',
      '--exit-code',
      'success',
      '--junit',
      path.join(dir, 'junit.xml'),
      '--evidence-ref',
      'evidence-stage10-production-smoke-123',
      '--out',
      out,
    ]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(RESULT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.evidence.ref).toBe('evidence-stage10-production-smoke-123');
  });

  it('action mode triggers rollback [FF] with the configured strategy', () => {
    const dir = tempDir();
    const out = path.join(dir, 'action.json');
    const result = runCli([
      '--mode',
      'action',
      '--strategy',
      'blue-green',
      '--scale-down-delay-seconds',
      '300',
      '--smoke-duration-seconds',
      '180',
      '--cdn-duration-seconds',
      '60',
      '--dry-run',
      '--out',
      out,
    ]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(ACTION_KIND);
    expect(report.trigger).toBe('rollback');
    expect(report.mode).toBe('FF');
  });
});

describe('wiring en deploy.yml (tasks 1.1, 1.6, 1.8)', () => {
  it('replaces the placeholder with the real job gated by CDN (task 1.1)', () => {
    const job = deploy.jobs['testing-production-smoke'];
    expect(job).toBeTruthy();
    expect(String(job.name)).not.toContain('placeholder');
    expect(job.needs).toEqual(['cd-stage10-cdn-invalidation']);
    expect(job.if).toBe('always()');
    const hasMode = (step, mode) =>
      typeof step.run === 'string' &&
      step.run.includes('stage10-production-smoke.mjs') &&
      step.run.includes(`--mode ${mode}`);
    const precondition = job.steps.find((step) =>
      hasMode(step, 'precondition')
    );
    expect(precondition).toBeTruthy();
    const guard = job.steps.find((step) => hasMode(step, 'guard'));
    expect(guard).toBeTruthy();
    const smoke = job.steps.find(
      (step) =>
        typeof step.run === 'string' &&
        step.run.includes('playwright test --grep @smoke-prod')
    );
    expect(smoke).toBeTruthy();
    expect(smoke.run).toContain('playwright.smoke-prod.config.js');
    expect(smoke.run).toContain('timeout');
    expect(smoke.env.E2E_REMOTE).toBe('true');
    expect(smoke.env.BASE_URL).toContain('secrets.PROD_URL');
    expect(smoke.env.SMOKE_PROD_EMAIL).toContain('secrets.SMOKE_PROD_EMAIL');
    expect(smoke.env.SMOKE_PROD_PASSWORD).toContain(
      'secrets.SMOKE_PROD_PASSWORD'
    );
  });

  it('uploads JUnit + traces artifact and references it in the deployment event record (task 1.6)', () => {
    const job = deploy.jobs['testing-production-smoke'];
    const upload = job.steps.find((step) =>
      String(step.uses ?? '').startsWith('actions/upload-artifact@')
    );
    expect(upload?.with?.name).toBe(
      'evidence-stage10-production-smoke-${{ github.run_id }}'
    );
    expect(upload?.with?.['retention-days']).toBe(90);
    const recordJob = deploy.jobs['cd-stage10-deployment-event-record'];
    const recordStep = recordJob.steps.find(
      (step) =>
        typeof step.run === 'string' &&
        step.run.includes('stage10-deployment-event-record.mjs')
    );
    expect(recordStep.env.STAGE10_SMOKE_EVIDENCE_REF).toBe(
      'evidence-stage10-production-smoke-${{ github.run_id }}'
    );
  });

  it('triggers the failure action step on failure (task 1.7)', () => {
    const job = deploy.jobs['testing-production-smoke'];
    const action = job.steps.find(
      (step) =>
        typeof step.run === 'string' &&
        step.run.includes('stage10-production-smoke.mjs') &&
        step.run.includes('--mode action')
    );
    expect(action).toBeTruthy();
    expect(action.if).toBe('failure()');
  });

  it('is wired to the root through stage10-deploy-testing without direct needs (task 1.8)', () => {
    const aggregator = deploy.jobs['stage10-deploy-testing'];
    expect(aggregator.needs).toEqual(['testing-production-smoke']);
    expect(deploy.jobs['deploy-production'].needs).toContain(
      'stage10-deploy-testing'
    );
    expect(deploy.jobs['deploy-production'].needs).not.toContain(
      'testing-production-smoke'
    );
  });

  it('uses a dedicated read-only identity namespace in the spec and fixture', () => {
    expect(specText).toContain('@smoke-prod');
    expect(specText).toContain('smokeProdCredentials');
    expect(specText).not.toContain('adminCredentials');
    const fixture = fs.readFileSync(
      path.join(ROOT, 'e2e/fixtures/test-data.js'),
      'utf8'
    );
    expect(fixture).toContain('smokeProdCredentials');
    expect(fixture).toContain('SMOKE_PROD_EMAIL');
  });
});
