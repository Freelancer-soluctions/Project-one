import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  ATTESTATION_KIND,
  DEFAULT_CONFIG_PATH,
  MONITORING_ALERTS,
  REPORT_KIND,
  ROLE_KEYS,
  SEVERITY_LEVELS,
  STAGE11_AGGREGATOR_REGISTRATION,
  validateAttestation,
  validateConfig,
  validateSnsStatus,
  verifyProvisioning,
} from './incident-response-alerting.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CLI = path.join(ROOT, 'scripts', 'ci', 'incident-response-alerting.mjs');
const CONFIG = JSON.parse(
  fs.readFileSync(path.join(ROOT, DEFAULT_CONFIG_PATH), 'utf8')
);
const SAMPLE_ATTESTATION = JSON.parse(
  fs.readFileSync(
    path.join(ROOT, 'config', 'incident-response-attestation.sample.json'),
    'utf8'
  )
);
const NOW = new Date('2026-12-20T12:00:00Z');
const DEPLOY_TEXT = fs.readFileSync(
  path.join(ROOT, '.github', 'workflows', 'deploy.yml'),
  'utf8'
);
const DEPLOY = parse(DEPLOY_TEXT);
const MODULE_MAIN = fs.readFileSync(
  path.join(
    ROOT,
    'infrastructure',
    'modules',
    'incident-response-alerting',
    'main.tf'
  ),
  'utf8'
);
const MODULE_VARS = fs.readFileSync(
  path.join(
    ROOT,
    'infrastructure',
    'modules',
    'incident-response-alerting',
    'variables.tf'
  ),
  'utf8'
);
const MODULE_OUTPUTS = fs.readFileSync(
  path.join(
    ROOT,
    'infrastructure',
    'modules',
    'incident-response-alerting',
    'outputs.tf'
  ),
  'utf8'
);
const STAGING_MAIN = fs.readFileSync(
  path.join(ROOT, 'infrastructure', 'envs', 'staging', 'main.tf'),
  'utf8'
);
const STAGING_VARS = fs.readFileSync(
  path.join(ROOT, 'infrastructure', 'envs', 'staging', 'variables.tf'),
  'utf8'
);

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs)
    fs.rmSync(dir, { recursive: true, force: true });
});

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'incident-response-'));
  createdDirs.push(dir);
  return dir;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function attestation(overrides = {}) {
  return { ...clone(SAMPLE_ATTESTATION), ...overrides };
}

function snsStatus(overrides = {}) {
  return {
    topicArn: 'arn:aws:sns:us-east-1:123456789012:project-one-staging-alerts',
    exists: true,
    subscriptions: [
      {
        protocol: 'email',
        subscriptionArn:
          'arn:aws:sns:us-east-1:123456789012:project-one-staging-alerts:abc',
      },
    ],
    ...overrides,
  };
}

describe('provider decision and free-tier limits (task 1.1)', () => {
  it('selects JSM Free with PagerDuty Free fallback and excludes Grafana IRM for Colombia SMS', () => {
    expect(validateConfig(CONFIG)).toEqual([]);
    expect(CONFIG.provider.selected).toBe('jira-service-management');
    expect(CONFIG.provider.plan).toBe('Free');
    expect(CONFIG.provider.fallback).toBe('pagerduty');
    expect(CONFIG.provider.excluded).toBe('grafana-irm');
    expect(CONFIG.provider.limits.jiraServiceManagementFree).toMatchObject({
      agents: 3,
      smsPerMonth: 200,
    });
    expect(CONFIG.provider.limits.pagerdutyFree).toMatchObject({
      users: 5,
      smsAndPhonePerMonth: 100,
      phoneCalls: false,
    });
    expect(CONFIG.provider.limits.grafanaIrmFree).toMatchObject({
      users: 3,
      smsColombia: false,
    });
    expect(CONFIG.provider.openQuestion).toMatch(/JSM|PagerDuty/);
  });

  it('rejects wrong provider, plans, limits, or decision', () => {
    for (const [mutate, expected] of [
      [(c) => delete c.provider, /provider/],
      [(c) => (c.provider.selected = 'grafana-irm'), /jira-service-management/],
      [(c) => (c.provider.plan = 'Standard'), /Free/],
      [(c) => (c.provider.fallback = 'grafana-irm'), /pagerduty/],
      [(c) => (c.provider.excluded = 'pagerduty'), /grafana-irm/],
      [(c) => (c.provider.decision = ''), /decision/],
      [(c) => (c.provider.openQuestion = ''), /openQuestion/],
      [
        (c) => (c.provider.limits.jiraServiceManagementFree.agents = 2),
        /agents/,
      ],
      [
        (c) => (c.provider.limits.jiraServiceManagementFree.smsPerMonth = 100),
        /smsPerMonth/,
      ],
      [(c) => (c.provider.limits.pagerdutyFree.users = 10), /users/],
      [
        (c) => (c.provider.limits.pagerdutyFree.smsAndPhonePerMonth = 500),
        /smsAndPhonePerMonth/,
      ],
      [
        (c) => (c.provider.limits.pagerdutyFree.phoneCalls = true),
        /phoneCalls/,
      ],
      [
        (c) => (c.provider.limits.grafanaIrmFree.smsColombia = true),
        /smsColombia/,
      ],
    ]) {
      const bad = clone(CONFIG);
      mutate(bad);
      expect(validateConfig(bad).join(' ')).toMatch(expected);
    }
    expect(validateConfig(null).join(' ')).toMatch(/object/);
  });
});

describe('on-call schedule, escalation policy, routing rule (task 1.2)', () => {
  it('defines 24x7 schedule, 3 escalation levels, and routing rule', () => {
    const onCall = CONFIG.onCall;
    expect(onCall.schedule).toMatchObject({
      name: 'platform-oncall',
      timezone: 'America/Bogota',
      coverage: '24x7',
      rotation: 'weekly',
    });
    expect(onCall.escalationPolicy.levels).toHaveLength(3);
    expect(onCall.escalationPolicy.levels[0]).toMatchObject({
      level: 1,
      target: 'primary-oncall',
      timeoutMinutes: 5,
    });
    expect(onCall.routingRule).toMatchObject({
      name: 'cloudwatch-alarms-to-oncall',
      targetSchedule: 'platform-oncall',
      escalationPolicy: 'platform-escalation',
    });
    expect(onCall.routingRule.severityMapping).toEqual({
      CRITICAL: 'SEV1',
      ERROR: 'SEV2',
      WARNING: 'SEV3',
      INFO: 'SEV4',
    });
    expect(onCall.provisioning.attestationKind).toBe(ATTESTATION_KIND);
    expect(onCall.provisioning.maxAgeDays).toBe(30);
  });

  it('rejects missing schedule, escalation levels, or routing fields', () => {
    for (const [mutate, expected] of [
      [(c) => delete c.onCall, /onCall/],
      [(c) => (c.onCall.schedule.coverage = 'business-hours'), /coverage/],
      [(c) => (c.onCall.schedule.timezone = ''), /timezone/],
      [(c) => (c.onCall.escalationPolicy.levels = []), /3 levels/],
      [
        (c) => (c.onCall.escalationPolicy.levels[0].timeoutMinutes = 0),
        /timeoutMinutes/,
      ],
      [
        (c) => (c.onCall.routingRule.targetSchedule = 'other'),
        /targetSchedule/,
      ],
      [
        (c) => (c.onCall.routingRule.severityMapping.CRITICAL = 'SEV9'),
        /severityMapping/,
      ],
      [
        (c) => (c.onCall.provisioning.attestationKind = 'other'),
        /attestationKind/,
      ],
      [(c) => (c.onCall.provisioning.maxAgeDays = 0), /maxAgeDays/],
    ]) {
      const bad = clone(CONFIG);
      mutate(bad);
      expect(validateConfig(bad).join(' ')).toMatch(expected);
    }
  });
});

describe('SMS paging decision for Colombia (task 1.6)', () => {
  it('documents Colombia SMS decision and fallback channels', () => {
    expect(CONFIG.smsColombia.primaryChannel).toBe('sms');
    expect(CONFIG.smsColombia.grafanaSmsColombiaAvailable).toBe(false);
    expect(CONFIG.smsColombia.fallbackChannels).toEqual(
      expect.arrayContaining(['email', 'push', 'slack'])
    );
    expect(CONFIG.smsColombia.decision).toMatch(/Colombia/);
    expect(CONFIG.smsColombia.decision).toMatch(/Grafana/);
    expect(CONFIG.smsColombia.decision).toMatch(/JSM|PagerDuty/);
    const doc = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'stage11-incident-response-alerting.md'),
      'utf8'
    );
    expect(doc).toMatch(/Colombia/);
    expect(doc).toMatch(/SMS/);
    expect(doc).toMatch(/Grafana/);
  });

  it('rejects a config without the Colombia decision', () => {
    const bad = clone(CONFIG);
    bad.smsColombia.grafanaSmsColombiaAvailable = true;
    expect(validateConfig(bad).join(' ')).toMatch(
      /grafanaSmsColombiaAvailable/
    );
    const bad2 = clone(CONFIG);
    bad2.smsColombia.decision = 'usar sms';
    expect(validateConfig(bad2).join(' ')).toMatch(/Colombia/);
  });
});

describe('severity classification and incident roles (tasks 1.4, 1.5)', () => {
  it('defines SEV1-SEV4 with users/data/SLO criteria and response targets', () => {
    expect(Object.keys(CONFIG.severities).sort()).toEqual([
      'SEV1',
      'SEV2',
      'SEV3',
      'SEV4',
    ]);
    for (const level of SEVERITY_LEVELS) {
      const entry = CONFIG.severities[level];
      expect(entry.criteria.users).toBeTruthy();
      expect(entry.criteria.data).toBeTruthy();
      expect(entry.criteria.slo).toBeTruthy();
      expect(entry.responseTargetMinutes).toBeGreaterThan(0);
      expect(typeof entry.postmortemRequired).toBe('boolean');
    }
    expect(CONFIG.severities.SEV1.responseTargetMinutes).toBe(15);
    expect(CONFIG.severities.SEV1.postmortemRequired).toBe(true);
  });

  it('defines Incident Commander, Comunicaciones, and Operaciones roles', () => {
    for (const key of ROLE_KEYS) {
      expect(CONFIG.roles[key].name).toBeTruthy();
      expect(CONFIG.roles[key].responsibilities).toBeTruthy();
    }
    expect(CONFIG.roles.incidentCommander.name).toMatch(/Incident Commander/);
    expect(CONFIG.roles.communications.name).toMatch(/Comunicaciones/);
    expect(CONFIG.roles.operations.name).toMatch(/Operaciones/);
  });

  it('rejects missing severity criteria or roles', () => {
    const missingSeverity = clone(CONFIG);
    delete missingSeverity.severities.SEV3;
    expect(validateConfig(missingSeverity).join(' ')).toMatch(
      /SEV1, SEV2, SEV3/
    );

    const missingSlo = clone(CONFIG);
    missingSlo.severities.SEV2.criteria.slo = '';
    expect(validateConfig(missingSlo).join(' ')).toMatch(/criteria\.slo/);

    const missingRole = clone(CONFIG);
    missingRole.roles.operations.responsibilities = '';
    expect(validateConfig(missingRole).join(' ')).toMatch(/operations/);
  });
});

describe('runbooks per monitoring alert (task 1.7)', () => {
  it('references burn-rate, falco, uptime, and crash-loop runbooks', () => {
    expect(CONFIG.runbooks.map((entry) => entry.alert)).toEqual(
      MONITORING_ALERTS
    );
    for (const entry of CONFIG.runbooks) {
      const text = fs.readFileSync(path.join(ROOT, entry.file), 'utf8');
      expect(text.toLowerCase()).toContain(entry.alert);
      expect(text).toMatch(/Situación/);
      expect(text).toMatch(/Primer paso/);
      expect(text).toMatch(/Escalado/);
      expect(text).toMatch(/SEV[1-4]/);
    }
  });

  it('fails verification when a runbook is missing', () => {
    const bad = clone(CONFIG);
    bad.runbooks[0].file = 'docs/runbooks/incidents/missing.md';
    const report = verifyProvisioning({
      config: bad,
      attestation: attestation(),
      root: ROOT,
      now: NOW,
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.checks.runbooks).toBe(false);
    expect(report.errors.join(' ')).toMatch(/runbook for burn-rate is missing/);
  });
});

describe('on-call provisioning attestation and SNS health (task 1.8)', () => {
  it('accepts a fresh complete attestation that matches the config', () => {
    const result = validateAttestation(SAMPLE_ATTESTATION, {
      config: CONFIG,
      now: NOW,
    });
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('fails closed on invalid, mismatched, future, stale, or failed attestations', () => {
    const stale = attestation({ verifiedAt: '2026-10-01T00:00:00Z' });
    const cases = [
      [null, /object/],
      [attestation({ kind: 'other' }), /kind/],
      [attestation({ provider: 'grafana-irm' }), /provider/],
      [attestation({ plan: 'Standard' }), /plan/],
      [attestation({ active: false }), /active/],
      [
        attestation({ schedule: { id: '', name: 'platform-oncall' } }),
        /schedule\.id/,
      ],
      [
        attestation({
          schedule: { id: 'S', name: 'other', timezone: 'America/Bogota' },
        }),
        /schedule\.name/,
      ],
      [
        attestation({
          escalationPolicy: { id: '', name: 'platform-escalation' },
        }),
        /escalationPolicy\.id/,
      ],
      [
        attestation({
          routingRule: { id: '', name: 'cloudwatch-alarms-to-oncall' },
        }),
        /routingRule\.id/,
      ],
      [attestation({ verifiedAt: '2026-12-21T00:00:00Z' }), /future/],
      [stale, /older than 30 days/],
      [attestation({ verifiedBy: '' }), /verifiedBy/],
      [
        attestation({
          notificationTest: { passed: false, testedAt: '2026-12-20T00:00:00Z' },
        }),
        /passed/,
      ],
      [
        attestation({ notificationTest: { passed: true, testedAt: 'bad' } }),
        /testedAt/,
      ],
      [
        attestation({
          notificationTest: { passed: true, testedAt: '2026-12-21T00:00:00Z' },
        }),
        /future/,
      ],
    ];
    for (const [value, expected] of cases) {
      const result = validateAttestation(value, { config: CONFIG, now: NOW });
      expect(result.ok).toBe(false);
      expect(result.errors.join(' ')).toMatch(expected);
    }
    expect(
      validateAttestation(SAMPLE_ATTESTATION, { config: CONFIG, now: 'bad' }).ok
    ).toBe(false);
  });

  it('validates live SNS status: topic exists and subscription confirmed', () => {
    expect(validateSnsStatus(snsStatus(), { config: CONFIG }).ok).toBe(true);
    const cases = [
      [null, /object/],
      [snsStatus({ topicArn: '' }), /topicArn/],
      [snsStatus({ exists: false }), /does not exist/],
      [snsStatus({ subscriptions: [] }), /no subscriptions/],
      [
        snsStatus({
          subscriptions: [
            { protocol: 'email', subscriptionArn: 'PendingConfirmation' },
          ],
        }),
        /confirmed email subscription/,
      ],
      [
        snsStatus({
          subscriptions: [{ protocol: 'sms', subscriptionArn: 'arn:sub' }],
        }),
        /confirmed email subscription/,
      ],
    ];
    for (const [value, expected] of cases) {
      const result = validateSnsStatus(value, { config: CONFIG });
      expect(result.ok).toBe(false);
      expect(result.errors.join(' ')).toMatch(expected);
    }
  });

  it('verifyProvisioning passes against the real repository files', () => {
    const report = verifyProvisioning({
      config: CONFIG,
      attestation: SAMPLE_ATTESTATION,
      snsStatus: snsStatus(),
      root: ROOT,
      now: NOW,
    });
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.errors).toEqual([]);
    expect(report.checks).toMatchObject({
      config: true,
      providerDecision: true,
      smsDecision: true,
      onCallProvisioning: true,
      snsWiring: true,
      severities: true,
      roles: true,
      runbooks: true,
      ciVerification: true,
      snsLive: true,
      aggregatorContract: true,
    });
    expect(report.snsLiveChecked).toBe(true);
    expect(report.aggregatorRegistration).toMatchObject(
      STAGE11_AGGREGATOR_REGISTRATION
    );
  });

  it('fails closed without attestation or when SNS check fails', () => {
    const missing = verifyProvisioning({
      config: CONFIG,
      attestation: null,
      root: ROOT,
      now: NOW,
    });
    expect(missing.verdict).toBe('FAIL');
    expect(missing.checks.onCallProvisioning).toBe(false);

    const badSns = verifyProvisioning({
      config: CONFIG,
      attestation: SAMPLE_ATTESTATION,
      snsStatus: snsStatus({ exists: false }),
      root: ROOT,
      now: NOW,
    });
    expect(badSns.verdict).toBe('FAIL');
    expect(badSns.checks.snsLive).toBe(false);

    const missingRoot = verifyProvisioning({
      config: CONFIG,
      attestation: SAMPLE_ATTESTATION,
      root: tmpDir(),
      now: NOW,
    });
    expect(missingRoot.verdict).toBe('FAIL');
    expect(missingRoot.checks.runbooks).toBe(false);
    expect(missingRoot.checks.snsWiring).toBe(false);
    expect(missingRoot.checks.ciVerification).toBe(false);
  });
});

describe('SNS Terraform wiring (task 1.3)', () => {
  it('creates the alerts SNS topic, CloudWatch-only publish policy, and on-call subscription', () => {
    expect(MODULE_MAIN).toMatch(
      /resource "aws_sns_topic" "alerts"[\s\S]*?name\s*=\s*var\.topic_name/
    );
    expect(MODULE_MAIN).toMatch(
      /resource "aws_sns_topic_subscription" "oncall"[\s\S]*?count\s*=\s*var\.oncall_endpoint != "" \? 1 : 0/
    );
    expect(MODULE_MAIN).toMatch(/Service\s*=\s*"cloudwatch\.amazonaws\.com"/);
    expect(MODULE_MAIN).toMatch(/aws:SourceAccount/);
    expect(MODULE_MAIN).toMatch(/"sns:Publish"/);
    expect(MODULE_OUTPUTS).toMatch(/output "topic_arn"/);
    expect(MODULE_OUTPUTS).toMatch(/output "alarm_actions"/);
    expect(MODULE_VARS).toMatch(/variable "oncall_protocol"/);
    expect(MODULE_VARS).toMatch(/variable "oncall_endpoint"/);
  });

  it('wires the module in staging with protocol/endpoint variables', () => {
    expect(STAGING_MAIN).toMatch(/module "incident_response_alerting"/);
    expect(STAGING_MAIN).toMatch(
      /source\s*=\s*"\.\.\/\.\.\/modules\/incident-response-alerting"/
    );
    expect(STAGING_MAIN).toMatch(
      /topic_name\s*=\s*var\.incident_response_topic_name/
    );
    expect(STAGING_MAIN).toMatch(
      /oncall_endpoint\s*=\s*var\.incident_response_oncall_endpoint/
    );
    expect(STAGING_VARS).toMatch(
      /variable "incident_response_oncall_endpoint"[\s\S]*?default\s*=\s*""/
    );
    expect(STAGING_VARS).toMatch(
      /variable "incident_response_oncall_protocol"[\s\S]*?default\s*=\s*"email"/
    );
    expect(CONFIG.sns.topicNamePattern).toContain('{environment}');
    expect(CONFIG.sns.alarmsSource).toContain('ci-stage11-cloudwatch-alarms');
    expect(CONFIG.sns.alarmActions).toContain('topic_arn');
  });
});

describe('deploy.yml CI verification job (task 1.8)', () => {
  it('adds the gated job with OIDC, SNS checks, attestation verify, and artifact', () => {
    const job = DEPLOY.jobs['cd-stage11-incident-response-alerting'];
    expect(job).toBeTruthy();
    expect(job.if).toBe("success() && vars.AWS_ROLE_ARN != ''");
    expect(job.permissions).toMatchObject({
      contents: 'read',
      'id-token': 'write',
    });
    expect(
      job.steps.some((s) =>
        s.uses?.startsWith('aws-actions/configure-aws-credentials@')
      )
    ).toBe(true);
    const runText = job.steps.map((s) => String(s.run || '')).join('\n');
    expect(runText).toMatch(/aws sns get-topic-attributes/);
    expect(runText).toMatch(/aws sns list-subscriptions-by-topic/);
    expect(runText).toMatch(/INCIDENT_RESPONSE_SNS_TOPIC_ARN/);
    expect(runText).toMatch(/ONCALL_ATTESTATION_JSON/);
    expect(runText).toMatch(/incident-response-alerting\.mjs verify/);
    expect(runText).toMatch(/--sns-status/);
    expect(
      job.steps.some(
        (s) =>
          s.uses?.startsWith('actions/upload-artifact@') &&
          String(s.with?.name || '').includes(
            'evidence-stage11-incident-response-alerting-${{ github.run_id }}'
          ) &&
          s.if === 'always()'
      )
    ).toBe(true);
  });

  it('exports the aggregator registration contract for ci-stage11-aggregator-topology', () => {
    expect(STAGE11_AGGREGATOR_REGISTRATION).toMatchObject({
      mode: 'stage11-monitoring',
      root: 'stage11-complete',
      job: 'cd-stage11-incident-response-alerting',
      conditionalSkip: {
        flag: 'AWS_ROLE_ARN',
        activeWhen: "vars.AWS_ROLE_ARN == ''",
        owner: 'ci-stage11-aggregator-topology',
      },
    });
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

  it('verify writes a PASS report with attestation and exits 0', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'verify.json');
    const result = runCli([
      'verify',
      '--attestation',
      path.join(ROOT, 'config', 'incident-response-attestation.sample.json'),
      '--allow-missing-sns-status',
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/PASS/);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.generatedAt).toBe(NOW.toISOString());
  });

  it('verify exits 1 on FAIL and 2 on bad args/files', () => {
    const dir = tmpDir();
    const badAttestation = path.join(dir, 'bad-attestation.json');
    const invalid = attestation({ verifiedAt: '2020-01-01T00:00:00Z' });
    fs.writeFileSync(badAttestation, JSON.stringify(invalid));
    const out = path.join(dir, 'verify.json');
    let result = runCli([
      'verify',
      '--attestation',
      badAttestation,
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(1);
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).verdict).toBe('FAIL');

    expect(runCli(['verify']).status).toBe(2);
    expect(
      runCli(['verify', '--attestation', path.join(dir, 'missing.json')]).status
    ).toBe(2);
    expect(
      runCli(['verify', '--attestation', badAttestation, '--now', 'bad']).status
    ).toBe(2);
    expect(
      runCli([
        'verify',
        '--attestation',
        badAttestation,
        '--sns-status',
        path.join(dir, 'missing.json'),
      ]).status
    ).toBe(2);
    expect(runCli(['unknown']).status).toBe(2);
  });
});

describe('documentation and scope', () => {
  it('documents provider decision, provisioning, SMS decision, severities, roles, runbooks, CI check', () => {
    const doc = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'stage11-incident-response-alerting.md'),
      'utf8'
    );
    expect(doc).toMatch(/JSM Free/);
    expect(doc).toMatch(/PagerDuty Free/);
    expect(doc).toMatch(/Grafana IRM/);
    expect(doc).toMatch(/Colombia/);
    expect(doc).toMatch(/SEV1/);
    expect(doc).toMatch(/SEV4/);
    expect(doc).toMatch(/Incident Commander/);
    expect(doc).toMatch(/Comunicaciones/);
    expect(doc).toMatch(/Operaciones/);
    expect(doc).toMatch(/burn-rate/);
    expect(doc).toMatch(/falco/i);
    expect(doc).toMatch(/uptime/i);
    expect(doc).toMatch(/crash-loop/);
    expect(doc).toMatch(/attestation|atestaci[oó]n/i);
    expect(doc).toMatch(/SNS/);
    expect(doc).toMatch(/ONCALL_ATTESTATION_JSON/);
  });

  it('marks the pipeline box exists and checks off all tasks', () => {
    const pipeline = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'ci-cd-pipeline-empresarial.md'),
      'utf8'
    );
    expect(pipeline).toMatch(
      /cd-stage11-incident-response-alerting \[BLOCKING\] \(exists\)/
    );
    const tasks = fs.readFileSync(
      path.join(
        ROOT,
        'openspec',
        'changes',
        'cd-stage11-incident-response-alerting',
        'tasks.md'
      ),
      'utf8'
    );
    for (const id of [
      '1.1',
      '1.2',
      '1.3',
      '1.4',
      '1.5',
      '1.6',
      '1.7',
      '1.8',
      '2.1',
      '2.2',
      '2.3',
    ]) {
      expect(tasks).toMatch(
        new RegExp(`^- \\[x\\] ${id.replace('.', '\\.')}`, 'm')
      );
    }
  });
});
