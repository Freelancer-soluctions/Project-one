import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  ANNOUNCEMENT_KIND,
  ATTESTATION_VALIDATION_KIND,
  DEFAULT_CONFIG_PATH,
  REPORT_KIND,
  REQUIRED_COMPONENTS,
  REQUIRED_STATUSES,
  buildIncidentAnnouncement,
  validateAttestation,
  validateConfig,
  verifyStatusPage,
} from './status-page.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CLI = path.join(ROOT, 'scripts', 'ci', 'status-page.mjs');
const CONFIG = JSON.parse(
  fs.readFileSync(path.join(ROOT, DEFAULT_CONFIG_PATH), 'utf8')
);
const ATTESTATION_PATH = path.join(ROOT, CONFIG.attestation.samplePath);
const ATTESTATION = JSON.parse(fs.readFileSync(ATTESTATION_PATH, 'utf8'));
const INCIDENT_PATH = path.join(ROOT, CONFIG.verification.announcementSample);
const INCIDENT = JSON.parse(fs.readFileSync(INCIDENT_PATH, 'utf8'));
const NOW = new Date('2026-12-21T12:00:00Z');

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs)
    fs.rmSync(dir, { recursive: true, force: true });
});

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'status-page-'));
  createdDirs.push(dir);
  return dir;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function sampleAttestation(overrides = {}) {
  return { ...clone(ATTESTATION), ...overrides };
}

function sampleIncident(overrides = {}) {
  return { ...clone(INCIDENT), ...overrides };
}

describe('tool decision and hosting (tasks 1.1, 1.2)', () => {
  it('selects Uptime Kuma (MIT) and documents alternatives', () => {
    expect(validateConfig(CONFIG)).toEqual([]);
    expect(CONFIG.tool.selected).toBe('uptime-kuma');
    expect(CONFIG.tool.license).toBe('MIT');
    expect(CONFIG.tool.image).toBe('louislam/uptime-kuma:1.23.16');
    expect(CONFIG.tool.image).not.toMatch(/:latest/);
    expect(CONFIG.tool.notifiers).toEqual(
      expect.arrayContaining(['email', 'webhook'])
    );
    expect(CONFIG.tool.alternatives.openstatus.license).toBe('AGPL-3.0');
    expect(CONFIG.tool.alternatives.upptime.license).toBe('MIT');
    expect(CONFIG.tool.alternatives.kener.license).toBe('MIT');
    expect(CONFIG.tool.alternatives.gatus.license).toBe('Apache-2.0');
  });

  it('rejects tool configs with :latest, wrong license or missing decision', () => {
    const cases = [
      [(c) => (c.tool.selected = 'other'), /tool\.selected/],
      [(c) => (c.tool.license = 'GPL-3.0'), /tool\.license/],
      [(c) => (c.tool.image = 'louislam/uptime-kuma:latest'), /:latest/],
      [(c) => (c.tool.notifiers = ['email']), /notifiers/],
      [(c) => (c.tool.decision = ''), /decision/],
      [(c) => (c.tool.alternatives.openstatus.license = 'MIT'), /AGPL/],
    ];
    for (const [mutate, expected] of cases) {
      const config = clone(CONFIG);
      mutate(config);
      expect(validateConfig(config).join(' ')).toMatch(expected);
    }
  });

  it('declares a self-host ECS Fargate + EFS module with pinned Uptime Kuma image', () => {
    expect(CONFIG.hosting.decision).toBe('self-host-ecs-fargate-efs');
    expect(CONFIG.hosting.efsMountPath).toBe('/app/data');
    const [mainPath, varsPath, outputsPath] = CONFIG.hosting.moduleFiles;
    const main = fs.readFileSync(path.join(ROOT, mainPath), 'utf8');
    const vars = fs.readFileSync(path.join(ROOT, varsPath), 'utf8');
    const outputs = fs.readFileSync(path.join(ROOT, outputsPath), 'utf8');
    expect(main).toContain('"FARGATE"');
    expect(main).toContain('aws_efs_file_system');
    expect(main).toContain('aws_efs_access_point');
    expect(main).toContain('containerPath = "/app/data"');
    expect(main).toContain('aws_lb"');
    expect(main).toContain('aws_wafv2_web_acl_association');
    expect(vars).toContain('louislam/uptime-kuma:1.23.16');
    expect(vars).toContain(':latest');
    expect(outputs).toContain('output "status_page_url"');
  });

  it('wires module status_page in staging main.tf and variables.tf', () => {
    const main = fs.readFileSync(
      path.join(ROOT, CONFIG.hosting.stagingMain),
      'utf8'
    );
    const vars = fs.readFileSync(
      path.join(ROOT, CONFIG.hosting.stagingVars),
      'utf8'
    );
    expect(main).toContain('module "status_page"');
    expect(main).toContain('source = "../../modules/status-page"');
    expect(main).toContain('module.waf.web_acl_arn');
    expect(main).toContain('module.ecs.cluster_name');
    expect(vars).toContain('variable "status_page_image"');
    expect(vars).toContain('variable "status_page_certificate_arn"');
  });

  it('rejects hosting config that is not self-host with public access', () => {
    for (const [mutate, expected] of [
      [(c) => (c.hosting.decision = 'saas'), /hosting\.decision/],
      [(c) => (c.hosting.publicAccess = false), /publicAccess/],
      [(c) => (c.hosting.efsMountPath = '/tmp'), /efsMountPath/],
      [(c) => (c.hosting.moduleFiles = []), /moduleFiles/],
    ]) {
      const config = clone(CONFIG);
      mutate(config);
      expect(validateConfig(config).join(' ')).toMatch(expected);
    }
  });
});

describe('components and subscriber notifications (task 1.3)', () => {
  it('configures api, web and database components with HTTP/TCP monitors', () => {
    expect(CONFIG.components.map((c) => c.id)).toEqual(REQUIRED_COMPONENTS);
    for (const component of CONFIG.components) {
      expect(component.checkIntervalSeconds).toBeGreaterThanOrEqual(30);
      if (component.type === 'http') {
        expect(component.monitor.urlEnv).toBeTruthy();
        expect(component.monitor.path).toBeTruthy();
      } else {
        expect(component.monitor.hostEnv).toBeTruthy();
        expect(component.monitor.portEnv).toBeTruthy();
      }
    }
    const web = CONFIG.components.find((c) => c.id === 'web');
    expect(web.frontendDependent).toBe(true);
  });

  it('configures subscriber email notifications with double opt-in and webhook', () => {
    expect(CONFIG.notifications.subscribers.enabled).toBe(true);
    expect(CONFIG.notifications.subscribers.channel).toBe('email');
    expect(CONFIG.notifications.subscribers.doubleOptIn).toBe(true);
    expect(CONFIG.notifications.subscribers.events).toEqual(
      expect.arrayContaining(['incident-open', 'incident-resolve'])
    );
    expect(CONFIG.notifications.notifierChannels).toEqual(
      expect.arrayContaining(['email', 'webhook'])
    );
    expect(CONFIG.notifications.email.enabled).toBe(true);
    expect(CONFIG.notifications.webhook.enabled).toBe(true);
    expect(CONFIG.notifications.noPII).toBe(true);
  });

  it('fails when required component or notification fields are missing', () => {
    const cases = [
      [
        (c) => (c.components = c.components.slice(0, 2)),
        /must include database/,
      ],
      [
        (c) => (c.components[0].checkIntervalSeconds = 10),
        /checkIntervalSeconds/,
      ],
      [(c) => delete c.components[2].monitor.hostEnv, /tcp component database/],
      [(c) => (c.notifications.subscribers.doubleOptIn = false), /doubleOptIn/],
      [(c) => (c.notifications.noPII = false), /notifications\.noPII/],
      [(c) => (c.notifications.notifierChannels = ['email']), /webhook/],
    ];
    for (const [mutate, expected] of cases) {
      const config = clone(CONFIG);
      mutate(config);
      expect(validateConfig(config).join(' ')).toMatch(expected);
    }
  });
});

describe('incident response integration (task 1.4)', () => {
  it('configures incident response integration with statuses, components and update cadence', () => {
    const integration = CONFIG.incidentIntegration;
    expect(integration.ownerRole).toBe('communications');
    expect(integration.announcementStatuses).toEqual(REQUIRED_STATUSES);
    expect(integration.updateCadenceMinutes).toEqual({
      SEV1: 30,
      SEV2: 60,
      SEV3: 120,
      SEV4: 480,
    });
    expect(integration.severityComponents.SEV1).toEqual([
      'api',
      'web',
      'database',
    ]);
    expect(integration.severityComponents.SEV4).toEqual([]);
    expect(integration.noPII).toBe(true);
    expect(integration.webhook.urlEnv).toBeTruthy();
    expect(integration.webhook.tokenEnv).toBeTruthy();
  });

  it('requires the announcement runbook with statuses, SEV cadence and no PII', () => {
    const runbook = fs.readFileSync(
      path.join(ROOT, CONFIG.incidentIntegration.runbook),
      'utf8'
    );
    for (const status of REQUIRED_STATUSES) {
      expect(runbook).toContain(status);
    }
    for (const sev of ['SEV1', 'SEV2', 'SEV3', 'SEV4']) {
      expect(runbook).toContain(sev);
    }
    expect(runbook).toMatch(/sin PII/i);
    expect(runbook).toMatch(/Comunicaciones/i);
  });

  it('builds an incident announcement with severity components and cadence', () => {
    const result = buildIncidentAnnouncement({
      config: CONFIG,
      incident: sampleIncident({ componentIds: undefined }),
      now: NOW,
    });
    expect(result.kind).toBe(ANNOUNCEMENT_KIND);
    expect(result.verdict).toBe('PASS');
    expect(result.errors).toEqual([]);
    expect(result.componentIds).toEqual(['api', 'database']);
    expect(result.announcement.updateCadenceMinutes).toBe(60);
    expect(result.announcement.nextUpdateBefore).toBe(
      '2026-12-21T13:00:00.000Z'
    );
    expect(result.announcement.notifySubscribers).toBe(true);
    expect(result.announcement.noPII).toBe(true);
    expect(result.announcement.ownerRole).toBe('communications');
    expect(result.announcement.webhook.urlEnv).toBe(
      'STATUS_PAGE_INCIDENT_WEBHOOK_URL'
    );
  });

  it('rejects PII in the announcement', () => {
    const byEmail = buildIncidentAnnouncement({
      config: CONFIG,
      incident: sampleIncident({ message: 'Contacto: user@example.com' }),
      now: NOW,
    });
    expect(byEmail.verdict).toBe('FAIL');
    expect(byEmail.errors.join(' ')).toMatch(/PII/);
    expect(byEmail.announcement).toBeNull();

    const byKey = buildIncidentAnnouncement({
      config: CONFIG,
      incident: sampleIncident({ email: 'user@example.com' }),
      now: NOW,
    });
    expect(byKey.verdict).toBe('FAIL');
    expect(byKey.errors.join(' ')).toMatch(/personal data/);
  });

  it('rejects invalid severity, status, fields and component ids', () => {
    const cases = [
      [{ incidentId: '' }, /incidentId/],
      [{ severity: 'SEV9' }, /severity/],
      [{ status: 'closed' }, /status/],
      [{ title: '' }, /title/],
      [{ message: '' }, /message/],
      [{ componentIds: ['unknown'] }, /unknown component/],
      [{ componentIds: 'api' }, /componentIds must be an array/],
    ];
    for (const [overrides, expected] of cases) {
      const result = buildIncidentAnnouncement({
        config: CONFIG,
        incident: sampleIncident(overrides),
        now: NOW,
      });
      expect(result.verdict).toBe('FAIL');
      expect(result.errors.join(' ')).toMatch(expected);
    }
  });
});

describe('attestation validation (task 2.3)', () => {
  it('validates the sample attestation (accessibility, components, notification delivery)', () => {
    const result = validateAttestation({
      config: CONFIG,
      attestation: ATTESTATION,
      now: NOW,
    });
    expect(result.kind).toBe(ATTESTATION_VALIDATION_KIND);
    expect(result.ok).toBe(true);
    expect(result.verdict).toBe('PASS');
    expect(result.errors).toEqual([]);
  });

  it('fails on stale/future attestation, invalid accessibility or TLS, missing components, or undelivered notifications', () => {
    const cases = [
      [{ kind: 'other' }, /attestation\.kind/],
      [{ tool: 'other' }, /attestation\.tool/],
      [{ url: 'ftp://status.example.com' }, /valid http/],
      [{ verifiedBy: '' }, /verifiedBy/],
      [{ verifiedAt: 'bad' }, /verifiedAt/],
      [{ verifiedAt: '2026-12-22T00:00:00Z' }, /future/],
      [{ verifiedAt: '2026-10-01T00:00:00Z' }, /older than 30 days/],
      [
        { accessibility: { ...ATTESTATION.accessibility, result: 'FAIL' } },
        /result must be PASS/,
      ],
      [
        { accessibility: { ...ATTESTATION.accessibility, statusCode: 404 } },
        /statusCode/,
      ],
      [
        { accessibility: { ...ATTESTATION.accessibility, tlsValid: false } },
        /tlsValid/,
      ],
      [{ components: ATTESTATION.components.slice(0, 2) }, /missing component/],
      [
        {
          components: [
            { ...ATTESTATION.components[0], visible: false },
            ...ATTESTATION.components.slice(1),
          ],
        },
        /must be visible/,
      ],
      [
        {
          subscriberNotifications: {
            ...ATTESTATION.subscriberNotifications,
            doubleOptIn: false,
          },
        },
        /doubleOptIn/,
      ],
      [
        {
          subscriberNotifications: {
            ...ATTESTATION.subscriberNotifications,
            testDelivered: false,
          },
        },
        /testDelivered/,
      ],
      [
        {
          incidentAnnouncement: {
            ...ATTESTATION.incidentAnnouncement,
            announced: false,
          },
        },
        /announced/,
      ],
      [
        {
          incidentAnnouncement: {
            ...ATTESTATION.incidentAnnouncement,
            status: 'closed',
          },
        },
        /not an allowed status/,
      ],
    ];
    for (const [overrides, expected] of cases) {
      const result = validateAttestation({
        config: CONFIG,
        attestation: sampleAttestation(overrides),
        now: NOW,
      });
      expect(result.ok).toBe(false);
      expect(result.verdict).toBe('FAIL');
      expect(result.errors.join(' ')).toMatch(expected);
    }
    expect(
      validateAttestation({
        config: CONFIG,
        attestation: null,
        now: NOW,
      }).errors.join(' ')
    ).toMatch(/object/);
  });
});

describe('repository verification (tasks 1.1-1.4, 2.2)', () => {
  it('passes verify on the real repository', () => {
    const report = verifyStatusPage({
      config: CONFIG,
      root: ROOT,
      now: NOW,
    });
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.errors).toEqual([]);
    expect(report.checks).toMatchObject({
      config: true,
      toolDecision: true,
      hosting: true,
      terraform: true,
      stagingWiring: true,
      components: true,
      notifications: true,
      incidentIntegration: true,
      attestation: true,
      documentation: true,
      traceability: true,
      pipeline: true,
      notInDeploy: true,
      aggregator: true,
    });
  });

  it('fails closed when required files, wiring or pipeline mark are missing', () => {
    const dir = tmpDir();
    const missing = verifyStatusPage({ config: CONFIG, root: dir, now: NOW });
    expect(missing.verdict).toBe('FAIL');
    expect(missing.checks.terraform).toBe(false);
    expect(missing.checks.stagingWiring).toBe(false);
    expect(missing.checks.documentation).toBe(false);
    expect(missing.checks.traceability).toBe(false);
    expect(missing.checks.pipeline).toBe(false);
    expect(missing.checks.notInDeploy).toBe(false);

    const badConfig = clone(CONFIG);
    badConfig.tool.selected = 'other';
    const bad = verifyStatusPage({
      config: badConfig,
      root: ROOT,
      now: NOW,
    });
    expect(bad.verdict).toBe('FAIL');
    expect(bad.checks.config).toBe(false);
    expect(bad.checks.toolDecision).toBe(false);

    expect(
      verifyStatusPage({ config: CONFIG, root: ROOT, now: 'bad' }).verdict
    ).toBe('FAIL');
  });

  it('fails when deploy.yml defines a status-page job or pipeline mark is absent', () => {
    const overrides = {
      '.github/workflows/deploy.yml':
        'jobs:\n  cd-stage11-status-page:\n    runs-on: ubuntu-latest\n',
      'docs/ci-cd/ci-cd-pipeline-empresarial.md': 'no mark here',
    };
    const report = verifyStatusPage({
      config: CONFIG,
      root: ROOT,
      now: NOW,
      overrides,
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.checks.notInDeploy).toBe(false);
    expect(report.checks.pipeline).toBe(false);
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

  it('attestation writes a PASS report for the sample and exits 0', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'attestation.json');
    const result = runCli([
      'attestation',
      '--input',
      ATTESTATION_PATH,
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/PASS/);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(ATTESTATION_VALIDATION_KIND);
    expect(report.verdict).toBe('PASS');
  });

  it('announce writes a PASS report for the sample and exits 0', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'announce.json');
    const result = runCli([
      'announce',
      '--incident',
      INCIDENT_PATH,
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/PASS/);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(ANNOUNCEMENT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.announcement.componentIds).toEqual(['api']);
  });

  it('exits 1 on FAIL and 2 on bad args/files', () => {
    const dir = tmpDir();
    const badAttestation = path.join(dir, 'bad-attestation.json');
    fs.writeFileSync(
      badAttestation,
      JSON.stringify(sampleAttestation({ verifiedAt: 'bad' }))
    );
    expect(
      runCli([
        'attestation',
        '--input',
        badAttestation,
        '--now',
        NOW.toISOString(),
      ]).status
    ).toBe(1);
    expect(
      runCli(['attestation', '--input', path.join(dir, 'missing.json')]).status
    ).toBe(2);
    expect(runCli(['attestation']).status).toBe(2);

    const badIncident = path.join(dir, 'bad-incident.json');
    fs.writeFileSync(
      badIncident,
      JSON.stringify(sampleIncident({ severity: 'SEV9' }))
    );
    expect(
      runCli([
        'announce',
        '--incident',
        badIncident,
        '--now',
        NOW.toISOString(),
      ]).status
    ).toBe(1);
    expect(
      runCli(['announce', '--incident', path.join(dir, 'missing.json')]).status
    ).toBe(2);
    expect(runCli(['announce']).status).toBe(2);
    expect(
      runCli(['announce', '--incident', INCIDENT_PATH, '--now', 'bad']).status
    ).toBe(2);
    expect(runCli(['unknown']).status).toBe(2);
  });

  it('documents the status page and marks the pipeline box as existing', () => {
    const doc = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'stage11-status-page.md'),
      'utf8'
    );
    expect(doc).toMatch(/ADVISORY/);
    expect(doc).toMatch(/Uptime Kuma/);
    expect(doc).toMatch(/MIT/);
    expect(doc).toMatch(/ECS Fargate/);
    expect(doc).toMatch(/EFS/);
    expect(doc).toMatch(/doble opt-in|double opt-in/i);
    expect(doc).toMatch(/incident response/i);
    expect(doc).toMatch(/no se ejecut/i);
    const pipeline = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'ci-cd-pipeline-empresarial.md'),
      'utf8'
    );
    expect(pipeline).toMatch(/cd-stage11-status-page \[ADVISORY\] \(exists\)/);
  });
});
