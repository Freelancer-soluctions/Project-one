import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  ALERT_KIND,
  ASSISTED_ACTIONS,
  ASSISTED_KIND,
  CRASH_LOOP_THRESHOLD,
  DEFAULT_PATHS,
  REPORT_KIND,
  STAGE11_AGGREGATOR_REGISTRATION,
  evaluateCrashLoop,
  planAssistedAction,
  validateAlbTf,
  validateEcsServiceTf,
  validateLiveStatus,
  validateTaskDefinitionJson,
  validateTaskDefinitionTf,
  verifyAutoRemediation,
} from './stage11-auto-remediation.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CLI = path.join(ROOT, 'scripts', 'ci', 'stage11-auto-remediation.mjs');
const DEPLOY_TEXT = fs.readFileSync(
  path.join(ROOT, '.github', 'workflows', 'deploy.yml'),
  'utf8'
);
const DEPLOY = parse(DEPLOY_TEXT);
const NOW = new Date('2026-12-20T12:00:00Z');

const ECS_TF = fs.readFileSync(path.join(ROOT, DEFAULT_PATHS.ecsTf), 'utf8');
const ECS_VARS = fs.readFileSync(
  path.join(ROOT, DEFAULT_PATHS.ecsVars),
  'utf8'
);
const ALB_TF = fs.readFileSync(path.join(ROOT, DEFAULT_PATHS.albTf), 'utf8');
const ALB_VARS = fs.readFileSync(
  path.join(ROOT, DEFAULT_PATHS.albVars),
  'utf8'
);
const TASK_DEF_JSON = fs.readFileSync(
  path.join(ROOT, DEFAULT_PATHS.taskDefJson),
  'utf8'
);

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs)
    fs.rmSync(dir, { recursive: true, force: true });
});

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ecs-remediation-'));
  createdDirs.push(dir);
  return dir;
}

function liveStatus(overrides = {}) {
  const service = (environment) => ({
    environment,
    cluster: `project-one-${environment === 'production' ? 'prod' : environment}`,
    service: 'api',
    desiredCount: 2,
    runningCount: 2,
    deploymentController: { type: 'ECS' },
    deploymentConfiguration: {
      maximumPercent: 200,
      minimumHealthyPercent: 100,
      deploymentCircuitBreaker: { enable: true, rollback: true },
    },
    ...(overrides[environment] ?? {}),
  });
  return { services: [service('staging'), service('production')] };
}

describe('container healthCheck (task 1.1)', () => {
  it('validates the shipped staging task definition template', () => {
    const result = validateTaskDefinitionJson(TASK_DEF_JSON);
    expect(result.ok).toBe(true);
    expect(result.healthCheck.command.join(' ')).toMatch(/\/health/);
  });

  it('requires /health command and positive timings', () => {
    const taskDef = JSON.parse(TASK_DEF_JSON);
    delete taskDef.containerDefinitions[0].healthCheck;
    expect(validateTaskDefinitionJson(JSON.stringify(taskDef)).ok).toBe(false);

    const badCommand = JSON.parse(TASK_DEF_JSON);
    badCommand.containerDefinitions[0].healthCheck.command = ['CMD', 'true'];
    expect(validateTaskDefinitionJson(JSON.stringify(badCommand)).ok).toBe(
      false
    );

    const badInterval = JSON.parse(TASK_DEF_JSON);
    badInterval.containerDefinitions[0].healthCheck.interval = 0;
    const result = validateTaskDefinitionJson(JSON.stringify(badInterval));
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/interval/);

    expect(validateTaskDefinitionJson('{bad').ok).toBe(false);
    expect(validateTaskDefinitionJson('{}').ok).toBe(false);
  });

  it('validates the IaC ECS task definition healthCheck', () => {
    const result = validateTaskDefinitionTf(ECS_TF);
    expect(result.ok).toBe(true);
    expect(result.healthCheck.interval).toBe(30);
    expect(result.healthCheck.startPeriod).toBe(60);
  });

  it('fails when the ECS task definition has no healthCheck', () => {
    const result = validateTaskDefinitionTf(
      ECS_TF.replace(/healthCheck\s*=\s*\{[\s\S]*?\n {6}\}/, '')
    );
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/healthCheck/);
  });

  it('fails when the healthCheck command does not probe /health', () => {
    const result = validateTaskDefinitionTf(
      ECS_TF.replace(
        'http://127.0.0.1:${var.app_port}/health',
        'http://127.0.0.1:3000/'
      )
    );
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/\/health/);
  });
});

describe('ALB target group health check (task 1.2)', () => {
  it('validates the shipped ALB target group health check', () => {
    const result = validateAlbTf(ALB_TF, ALB_VARS);
    expect(result.ok).toBe(true);
  });

  it('fails when the target group has no health_check block', () => {
    const result = validateAlbTf(
      ALB_TF.replace(/health_check\s*\{[\s\S]*?\n {2}\}\n/, ''),
      ALB_VARS
    );
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/health_check/);
  });

  it('fails when the health check is disabled or has a bad matcher/path', () => {
    const disabled = validateAlbTf(
      ALB_TF.replace(
        'enabled             = true',
        'enabled             = false'
      ),
      ALB_VARS
    );
    expect(disabled.ok).toBe(false);
    expect(disabled.errors.join(' ')).toMatch(/enabled/);

    const matcher = validateAlbTf(
      ALB_TF.replace(
        'matcher             = "200"',
        'matcher             = "500"'
      ),
      ALB_VARS
    );
    expect(matcher.ok).toBe(false);

    const path = validateAlbTf(
      ALB_TF.replace(
        'path                = var.health_check_path',
        'path                = "/ready"'
      ),
      ALB_VARS
    );
    expect(path.ok).toBe(false);

    const badVar = validateAlbTf(
      ALB_TF,
      'variable "health_check_path" {\n default = "/x"\n}'
    );
    expect(badVar.ok).toBe(false);

    expect(validateAlbTf('', ALB_VARS).ok).toBe(false);
  });
});

describe('ECS scheduler replacement config (task 1.3)', () => {
  it('validates minimum/maximum healthy percent, circuit breaker, and desiredCount >= 2', () => {
    const result = validateEcsServiceTf({
      ecsText: ECS_TF,
      ecsVariablesText: ECS_VARS,
    });
    expect(result.ok).toBe(true);
    expect(result.config.deploymentMinimumHealthyPercent).toBe(100);
    expect(result.config.deploymentMaximumPercent).toBe(200);
    expect(result.config.desiredCountDefault).toBe(2);
  });

  it('fails when the circuit breaker is disabled or not rolling back', () => {
    for (const [needle, replacement] of [
      ['enable   = true', 'enable   = false'],
      ['rollback = true', 'rollback = false'],
    ]) {
      const result = validateEcsServiceTf({
        ecsText: ECS_TF.replace(needle, replacement),
        ecsVariablesText: ECS_VARS,
      });
      expect(result.ok).toBe(false);
      expect(result.errors.join(' ')).toMatch(/circuit_breaker/);
    }
    const missing = validateEcsServiceTf({
      ecsText: ECS_TF.replace(
        /deployment_circuit_breaker\s*\{[\s\S]*?\n {2}\}/,
        ''
      ),
      ecsVariablesText: ECS_VARS,
    });
    expect(missing.ok).toBe(false);
  });

  it('fails when healthy percents are invalid or desired_count default is below 2', () => {
    const badMax = validateEcsServiceTf({
      ecsText: ECS_TF.replace(
        'deployment_maximum_percent         = 200',
        'deployment_maximum_percent         = 250'
      ),
      ecsVariablesText: ECS_VARS,
    });
    expect(badMax.ok).toBe(false);
    expect(badMax.errors.join(' ')).toMatch(/maximum_percent/);

    const badMin = validateEcsServiceTf({
      ecsText: ECS_TF.replace(
        'deployment_minimum_healthy_percent = 100',
        'deployment_minimum_healthy_percent = 120'
      ),
      ecsVariablesText: ECS_VARS,
    });
    expect(badMin.ok).toBe(false);

    const badDefault = validateEcsServiceTf({
      ecsText: ECS_TF,
      ecsVariablesText: ECS_VARS.replace('default     = 2', 'default     = 1'),
    });
    expect(badDefault.ok).toBe(false);
    expect(badDefault.errors.join(' ')).toMatch(/desired_count/);
  });

  it('validates the live ECS service status for staging and production', () => {
    expect(validateLiveStatus(liveStatus()).ok).toBe(true);

    expect(validateLiveStatus({ services: [] }).ok).toBe(false);
    expect(
      validateLiveStatus({
        services: liveStatus().services.slice(0, 1),
      }).errors.join(' ')
    ).toMatch(/production/);

    const cases = [
      [{ desiredCount: 1 }, /desiredCount/],
      [{ runningCount: 0 }, /runningCount/],
      [{ runningCount: 3 }, /runningCount/],
      [{ deploymentController: { type: 'EXTERNAL' } }, /deploymentController/],
      [
        {
          deploymentConfiguration: {
            maximumPercent: 50,
            minimumHealthyPercent: 100,
            deploymentCircuitBreaker: { enable: true, rollback: true },
          },
        },
        /maximumPercent/,
      ],
      [
        {
          deploymentConfiguration: {
            maximumPercent: 200,
            minimumHealthyPercent: 150,
            deploymentCircuitBreaker: { enable: true, rollback: true },
          },
        },
        /minimumHealthyPercent/,
      ],
      [
        {
          deploymentConfiguration: {
            maximumPercent: 200,
            minimumHealthyPercent: 100,
            deploymentCircuitBreaker: { enable: true, rollback: false },
          },
        },
        /circuit breaker/,
      ],
    ];
    for (const [override, expected] of cases) {
      const result = validateLiveStatus(liveStatus({ staging: override }));
      expect(result.ok).toBe(false);
      expect(result.errors.join(' ')).toMatch(expected);
    }
  });

  it('verifyAutoRemediation passes with the shipped files and live status', () => {
    const result = verifyAutoRemediation({
      ecsText: ECS_TF,
      ecsVariablesText: ECS_VARS,
      albText: ALB_TF,
      albVariablesText: ALB_VARS,
      taskDefJsonText: TASK_DEF_JSON,
      liveStatus: liveStatus(),
    });
    expect(result.kind).toBe(REPORT_KIND);
    expect(result.verdict).toBe('PASS');
    expect(result.errors).toEqual([]);
    expect(result.checks).toMatchObject({
      containerHealthCheck: true,
      albTargetGroupHealthCheck: true,
      ecsService: true,
      liveStatus: true,
    });
  });

  it('verifyAutoRemediation fails closed on missing files or bad live status', () => {
    const missing = verifyAutoRemediation({});
    expect(missing.verdict).toBe('FAIL');

    const badLive = verifyAutoRemediation({
      ecsText: ECS_TF,
      ecsVariablesText: ECS_VARS,
      albText: ALB_TF,
      albVariablesText: ALB_VARS,
      taskDefJsonText: TASK_DEF_JSON,
      liveStatus: liveStatus({ production: { desiredCount: 1 } }),
    });
    expect(badLive.verdict).toBe('FAIL');
    expect(badLive.errors.join(' ')).toMatch(/production/);
  });
});

describe('crash-loop alert (task 1.4)', () => {
  function event(minutesAgo, service = 'api') {
    return {
      service,
      taskArn: `arn:task:${minutesAgo}`,
      stoppedAt: new Date(NOW.getTime() - minutesAgo * 60_000).toISOString(),
    };
  }

  it('alerts at 3 replacements in 5 minutes (default threshold)', () => {
    expect(CRASH_LOOP_THRESHOLD).toEqual({
      maxReplacements: 3,
      windowMinutes: 5,
    });
    const result = evaluateCrashLoop({
      events: [event(1), event(2), event(4)],
      now: NOW,
    });
    expect(result.kind).toBe(ALERT_KIND);
    expect(result.verdict).toBe('ALERT');
    expect(result.alerts).toHaveLength(1);
    expect(result.alerts[0]).toMatchObject({
      service: 'api',
      replacements: 3,
      windowMinutes: 5,
      threshold: 3,
      target: 'incident-response',
    });
  });

  it('does not alert below the threshold or with events outside the window', () => {
    let result = evaluateCrashLoop({ events: [event(1), event(2)], now: NOW });
    expect(result.verdict).toBe('OK');
    expect(result.alerts).toEqual([]);
    result = evaluateCrashLoop({
      events: [event(1), event(2), event(10)],
      now: NOW,
    });
    expect(result.verdict).toBe('OK');
  });

  it('groups by service and ignores future events', () => {
    const result = evaluateCrashLoop({
      events: [
        event(1, 'api'),
        event(2, 'api'),
        event(3, 'worker'),
        event(4, 'worker'),
        event(5, 'worker'),
        { service: 'api', stoppedAt: '2026-12-20T13:00:00Z' },
      ],
      now: NOW,
    });
    expect(result.verdict).toBe('ALERT');
    expect(result.alerts.map((a) => a.service)).toEqual(['worker']);
  });

  it('supports custom thresholds and rejects invalid input', () => {
    const custom = evaluateCrashLoop({
      events: [event(1), event(2)],
      now: NOW,
      maxReplacements: 2,
      windowMinutes: 5,
    });
    expect(custom.verdict).toBe('ALERT');
    expect(
      evaluateCrashLoop({
        events: [{ stoppedAt: 'bad' }],
        now: NOW,
      }).errors.join(' ')
    ).toMatch(/stoppedAt/);
    expect(evaluateCrashLoop({ events: 'not-array', now: NOW }).verdict).toBe(
      'FAIL'
    );
    expect(evaluateCrashLoop({ events: [], now: 'bad' }).verdict).toBe('FAIL');
  });
});

describe('assisted actions with audit (task 1.5)', () => {
  const base = {
    target: 'staging',
    reason: 'canary failing after deploy',
    approvedBy: 'release-lead',
    requestedBy: 'on-call',
    runId: '123',
    now: NOW,
  };

  it('plans rollback, flag-off, and force-scale with an audit record', () => {
    const rollback = planAssistedAction({
      ...base,
      action: 'rollback',
      previousTaskDefinition:
        'arn:aws:ecs:task-definition/project-one-staging-api:12',
    });
    expect(rollback.kind).toBe(ASSISTED_KIND);
    expect(rollback.verdict).toBe('PASS');
    expect(rollback.audit).toMatchObject({
      action: 'rollback',
      target: 'staging',
      approvedBy: 'release-lead',
      requestedBy: 'on-call',
      runId: '123',
      dispatchOnly: true,
      source: 'workflow_dispatch',
      requestedAt: NOW.toISOString(),
    });
    expect(rollback.plan.steps[0]).toMatchObject({
      command: 'ecs update-service',
      taskDefinition: 'arn:aws:ecs:task-definition/project-one-staging-api:12',
    });

    const scale = planAssistedAction({
      ...base,
      action: 'force-scale',
      desiredCount: '4',
    });
    expect(scale.verdict).toBe('PASS');
    expect(scale.plan.desiredCount).toBe(4);
    expect(scale.plan.steps[0]).toMatchObject({
      command: 'ecs update-service',
      desiredCount: 4,
    });

    const flagOff = planAssistedAction({
      ...base,
      action: 'flag-off',
      flag: 'FEATURE_CHECKOUT',
    });
    expect(flagOff.verdict).toBe('PASS');
    expect(flagOff.plan.flag).toBe('FEATURE_CHECKOUT');
    expect(flagOff.plan.steps.map((s) => s.command)).toEqual([
      'ecs register-task-definition',
      'ecs update-service',
    ]);
    expect(flagOff.plan.steps[0].note).toMatch(/FEATURE_FLAGS/);

    const flagAll = planAssistedAction({ ...base, action: 'flag-off' });
    expect(flagAll.plan.flag).toBe('all');
    expect(flagAll.verdict).toBe('PASS');
  });

  it('rejects invalid action requests (fail-closed, no plan)', () => {
    const cases = [
      [{ ...base, action: 'delete' }, /action/],
      [{ ...base, action: 'rollback' }, /previousTaskDefinition/],
      [{ ...base, action: 'force-scale', desiredCount: 1 }, /desiredCount/],
      [{ ...base, action: 'force-scale', desiredCount: 21 }, /desiredCount/],
      [{ ...base, action: 'force-scale', desiredCount: 'x' }, /desiredCount/],
      [{ ...base, action: 'flag-off', flag: 'bad-flag' }, /FEATURE_/],
      [
        {
          ...base,
          action: 'rollback',
          previousTaskDefinition: 'arn',
          reason: '',
        },
        /reason/,
      ],
      [
        {
          ...base,
          action: 'rollback',
          previousTaskDefinition: 'arn',
          approvedBy: '',
        },
        /approvedBy/,
      ],
      [
        {
          ...base,
          action: 'rollback',
          previousTaskDefinition: 'arn',
          requestedBy: '',
        },
        /requestedBy/,
      ],
      [
        {
          ...base,
          action: 'rollback',
          previousTaskDefinition: 'arn',
          target: 'dev',
        },
        /target/,
      ],
    ];
    for (const [input, expected] of cases) {
      const result = planAssistedAction(input);
      expect(result.verdict).toBe('FAIL');
      expect(result.errors.join(' ')).toMatch(expected);
      expect(result.plan.executionStatus).toBe('rejected');
    }
    expect(ASSISTED_ACTIONS).toEqual(['rollback', 'flag-off', 'force-scale']);
  });
});

describe('aggregator registration and dispatch semantics (tasks 1.6, 1.7)', () => {
  it('exports the registration contract for ci-stage11-aggregator-topology', () => {
    expect(STAGE11_AGGREGATOR_REGISTRATION).toMatchObject({
      mode: 'stage11-monitoring',
      root: 'stage11-complete',
      job: 'cd-stage11-auto-remediation-ecs',
      conditionalSkip: {
        flag: 'AWS_ROLE_ARN',
        activeWhen: "vars.AWS_ROLE_ARN == ''",
        ledger: 'DISABLED_JOBS/topology map',
        owner: 'ci-stage11-aggregator-topology',
      },
    });
  });

  it('uses the same condition in the deploy job (conditional skip without AWS)', () => {
    const job = DEPLOY.jobs['cd-stage11-auto-remediation-ecs'];
    expect(job).toBeTruthy();
    expect(job.if).toBe("success() && vars.AWS_ROLE_ARN != ''");
    expect(job.permissions).toMatchObject({
      contents: 'read',
      'id-token': 'write',
    });
    const runs = job.steps.map((s) => String(s.run || ''));
    expect(runs.some((r) => r.includes('describe-services'))).toBe(true);
    expect(
      runs.some((r) => r.includes('stage11-auto-remediation.mjs verify'))
    ).toBe(true);
    expect(
      job.steps.some(
        (s) =>
          s.uses?.startsWith('actions/upload-artifact@') &&
          String(s.with?.name || '').includes(
            'evidence-stage11-auto-remediation-${{ github.run_id }}'
          )
      )
    ).toBe(true);
    expect(
      job.steps.some((s) =>
        s.uses?.startsWith('aws-actions/configure-aws-credentials@')
      )
    ).toBe(true);
  });

  it('documents workflow_dispatch dispatch-only semantics vs aggregator skip', () => {
    const doc = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'stage11-auto-remediation-ecs.md'),
      'utf8'
    );
    expect(doc).toMatch(/workflow_dispatch/);
    expect(doc).toMatch(/dispatch-only/i);
    expect(doc).toMatch(/DISABLED_JOBS/);
    expect(doc).toMatch(/STAGE11_TOPOLOGY/);
    expect(doc).toMatch(/AWS_ROLE_ARN/);
    expect(doc).toMatch(/3 (replacements|reemplazos)/);
  });
});

describe('workflow wiring for assisted actions', () => {
  it('adds workflow_dispatch inputs for the assisted actions', () => {
    const inputs = DEPLOY.on.workflow_dispatch.inputs;
    expect(inputs.assisted_action).toBeTruthy();
    expect(inputs.assisted_action.options).toEqual([
      'none',
      ...ASSISTED_ACTIONS,
    ]);
    expect(inputs.assisted_target.options).toEqual(['staging', 'production']);
    for (const name of [
      'assisted_reason',
      'assisted_approved_by',
      'assisted_previous_task_definition',
      'assisted_desired_count',
      'assisted_flag',
    ]) {
      expect(inputs[name]).toBeTruthy();
    }
  });

  it('runs the assisted action only on workflow_dispatch and writes audit evidence', () => {
    const job = DEPLOY.jobs['stage11-assisted-action'];
    expect(job).toBeTruthy();
    expect(job.if).toContain("github.event_name == 'workflow_dispatch'");
    expect(job.if).toContain("inputs.assisted_action != 'none'");
    const runs = job.steps.map((s) => String(s.run || ''));
    expect(
      runs.some((r) => r.includes('stage11-auto-remediation.mjs assisted'))
    ).toBe(true);
    expect(
      runs.some(
        (r) =>
          r.includes('aws ecs update-service') && r.includes('--desired-count')
      )
    ).toBe(true);
    expect(
      runs.some(
        (r) =>
          r.includes('aws ecs update-service') &&
          r.includes('--task-definition')
      )
    ).toBe(true);
    expect(
      runs.some(
        (r) =>
          r.includes('register-task-definition') && r.includes('FEATURE_FLAGS')
      )
    ).toBe(true);
    expect(
      job.steps.some(
        (s) =>
          s.uses?.startsWith('actions/upload-artifact@') &&
          String(s.with?.name || '').includes(
            'evidence-stage11-assisted-action-${{ github.run_id }}'
          )
      )
    ).toBe(true);
    expect(DEPLOY_TEXT).toMatch(/--desired-count 2/);
    expect(DEPLOY_TEXT).toMatch(/maximumPercent=200/);
    expect(DEPLOY_TEXT).toMatch(/minimumHealthyPercent=100/);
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

  it('verify writes a PASS report and fails closed with bad status', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'verify.json');
    let result = runCli(['verify', '--now', NOW.toISOString(), '--out', out]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/PASS/);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');

    const statusPath = path.join(dir, 'status.json');
    fs.writeFileSync(
      statusPath,
      JSON.stringify(liveStatus({ production: { desiredCount: 1 } }))
    );
    result = runCli(['verify', '--status', statusPath, '--out', out]);
    expect(result.status).toBe(1);
    result = runCli(['verify', '--status', path.join(dir, 'missing.json')]);
    expect(result.status).toBe(2);
  });

  it('alert writes ALERT/OK reports and exits 1/0', () => {
    const dir = tmpDir();
    const events = path.join(dir, 'events.json');
    fs.writeFileSync(
      events,
      JSON.stringify([
        { service: 'api', stoppedAt: '2026-12-20T11:58:00Z' },
        { service: 'api', stoppedAt: '2026-12-20T11:57:00Z' },
        { service: 'api', stoppedAt: '2026-12-20T11:56:00Z' },
      ])
    );
    const out = path.join(dir, 'alert.json');
    let result = runCli([
      'alert',
      '--events',
      events,
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(1);
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).verdict).toBe('ALERT');

    fs.writeFileSync(events, JSON.stringify([]));
    result = runCli([
      'alert',
      '--events',
      events,
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).verdict).toBe('OK');

    result = runCli(['alert', '--events', path.join(dir, 'missing.json')]);
    expect(result.status).toBe(2);
    result = runCli(['alert', '--events', events, '--now', 'bad']);
    expect(result.status).toBe(2);
  });

  it('assisted writes the audit report and rejects invalid requests', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'assisted.json');
    let result = runCli([
      'assisted',
      '--action',
      'force-scale',
      '--target',
      'production',
      '--reason',
      'traffic spike',
      '--approved-by',
      'release-lead',
      '--requested-by',
      'on-call',
      '--run-id',
      '42',
      '--desired-count',
      '3',
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(ASSISTED_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.audit.runId).toBe('42');
    expect(report.plan.steps[0].desiredCount).toBe(3);

    result = runCli([
      'assisted',
      '--action',
      'rollback',
      '--target',
      'staging',
      '--reason',
      'x',
      '--approved-by',
      'y',
      '--requested-by',
      'z',
      '--out',
      out,
    ]);
    expect(result.status).toBe(1);
    expect(runCli(['unknown']).status).toBe(2);
  });
});

describe('documentation and docs traceability', () => {
  it('marks the change as existing in the pipeline box', () => {
    const pipeline = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'ci-cd-pipeline-empresarial.md'),
      'utf8'
    );
    expect(pipeline).toMatch(
      /cd-stage11-auto-remediation-ecs \[BLOCKING, cond\. skip no-AWS\] \(exists\)/
    );
  });
});
