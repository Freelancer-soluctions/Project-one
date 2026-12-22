import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  BTF_RESULT,
  BTF_STATUS,
  DEFAULT_CONFIG_PATH,
  PIPELINE_MARK,
  REPORT_KIND,
  REQUIRED_CAPABILITIES,
  REQUIRED_KUBERNETES_CAPS,
  REQUIRED_TUNED_RULES,
  STAGE11_AGGREGATOR_REGISTRATION,
  evaluateActivation,
  evaluateAlertVolume,
  validateConfig,
  verifyRuntimeSecurityFalco,
} from './runtime-security-falco.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CLI = path.join(ROOT, 'scripts', 'ci', 'runtime-security-falco.mjs');
const CONFIG = JSON.parse(
  fs.readFileSync(path.join(ROOT, DEFAULT_CONFIG_PATH), 'utf8')
);
const VALUES_TEXT = fs.readFileSync(
  path.join(ROOT, 'deploy', 'security', 'falco', 'falco-values.yaml'),
  'utf8'
);
const VALUES = parse(VALUES_TEXT);
const DEPLOY_TEXT = fs.readFileSync(
  path.join(ROOT, '.github', 'workflows', 'deploy.yml'),
  'utf8'
);
const DEPLOY = parse(DEPLOY_TEXT);
const NOW = new Date('2026-12-21T12:00:00Z');

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs)
    fs.rmSync(dir, { recursive: true, force: true });
});

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'falco-security-'));
  createdDirs.push(dir);
  return dir;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

describe('configuration (tasks 1.1-1.5)', () => {
  it('validates SSOT config as conditional-ADVISORY with the ECS Fargate N/A decision', () => {
    expect(validateConfig(CONFIG)).toEqual([]);
    expect(CONFIG.verdict).toBe('conditional-ADVISORY');
    expect(CONFIG.platform).toMatchObject({
      current: 'ecs-fargate',
      supportsEBPF: false,
      decision: 'reclassified-conditional-advisory',
      adr: 'ADR-003',
    });
    expect(CONFIG.platform.naRule).toMatch(/ECS Fargate/i);
    expect(CONFIG.platform.naRule).toMatch(/N\/A/);
    expect(CONFIG.aggregatorRegistration).toEqual(
      STAGE11_AGGREGATOR_REGISTRATION
    );
  });

  it('requires the modern eBPF driver, kernel >= 5.8, BTF and ring buffer', () => {
    expect(CONFIG.driver).toMatchObject({
      kind: 'modern_ebpf',
      kernelMinVersion: '5.8',
      requires: ['BTF', 'BPF ring buffer'],
      legacyKmod: false,
      adr: 'ADR-001',
    });
  });

  it('requires the four capabilities in least-privileged mode', () => {
    expect(CONFIG.capabilities.required).toEqual(REQUIRED_CAPABILITIES);
    expect(CONFIG.capabilities.kubernetesNames).toEqual(
      REQUIRED_KUBERNETES_CAPS
    );
    expect(CONFIG.capabilities.leastPrivileged).toBe(true);
    expect(REQUIRED_CAPABILITIES).toEqual([
      'CAP_SYS_BPF',
      'CAP_SYS_PERFMON',
      'CAP_SYS_RESOURCE',
      'CAP_SYS_PTRACE',
    ]);
  });

  it('records the BTF verification as not run on Fargate (real node pending)', () => {
    expect(CONFIG.btfVerification).toMatchObject({
      tool: 'bpftool',
      path: '/sys/kernel/btf/vmlinux',
      status: BTF_STATUS,
      result: BTF_RESULT,
      script: 'deploy/security/falco/check-btf.sh',
    });
    expect(CONFIG.btfVerification.command).toContain('bpftool');
    expect(CONFIG.btfVerification.checks).toEqual(['BTF', 'BPF ring buffer']);
    expect(BTF_STATUS).toBe('unverified-pending-real-node');
    expect(BTF_RESULT).toBe('not-run-on-fargate');
  });

  it('requires tuning of the noisy rules and the alarm volume as unverified live', () => {
    expect(CONFIG.tuning.status).toBe('unverified-pending-live-cluster');
    expect(CONFIG.tuning.maxAlertsPerHour).toBe(60);
    expect(CONFIG.tuning.tunedRules).toEqual(REQUIRED_TUNED_RULES);
    expect(CONFIG.tuning.rateLimit.maxPerMinute).toBeGreaterThan(0);
    expect(CONFIG.tuning.rateLimit.burst).toBeGreaterThan(0);
  });

  it('requires alert routing to the RESPONSE channel and Falco runbook', () => {
    expect(CONFIG.alertRouting).toMatchObject({
      channel: 'RESPONSE',
      target: 'incident-response-alerting',
      provider: 'falcosidekick',
      output: 'aws-sns',
      snsTopicNamePattern: 'project-one-{environment}-alerts',
      snsTopicArnEnv: 'INCIDENT_RESPONSE_SNS_TOPIC_ARN',
      runbook: 'docs/runbooks/incidents/falco.md',
      severityDefault: 'SEV1',
      adr: 'ADR-004',
    });
  });

  it('rejects drift in platform, driver, caps, BTF, tuning, routing or aggregator', () => {
    const cases = [
      (c) => (c.change = 'other'),
      (c) => (c.verdict = 'BLOCKING'),
      (c) => (c.platform.current = 'eks'),
      (c) => (c.platform.supportsEBPF = true),
      (c) => (c.platform.decision = 'adopted'),
      (c) => (c.platform.naRule = ''),
      (c) => (c.driver.kind = 'kmod'),
      (c) => (c.driver.kernelMinVersion = '4.19'),
      (c) => (c.driver.requires = ['kmod']),
      (c) => (c.driver.legacyKmod = true),
      (c) => (c.capabilities.required = ['CAP_SYS_ADMIN']),
      (c) => (c.capabilities.kubernetesNames = ['SYS_ADMIN']),
      (c) => (c.capabilities.leastPrivileged = false),
      (c) => (c.conditionalSkip.flag = 'OTHER_FLAG'),
      (c) => (c.conditionalSkip.skipWhen = 'always'),
      (c) => (c.conditionalSkip.owner = 'other'),
      (c) => (c.btfVerification.tool = 'other'),
      (c) => (c.btfVerification.path = '/proc/btf'),
      (c) => (c.btfVerification.status = 'verified'),
      (c) => (c.btfVerification.result = 'present'),
      (c) => (c.btfVerification.script = 'other.sh'),
      (c) => (c.deployment.kind = 'Deployment'),
      (c) => (c.deployment.applied = true),
      (c) => (c.tuning.status = 'verified'),
      (c) => (c.tuning.maxAlertsPerHour = 0),
      (c) => (c.tuning.tunedRules = ['Run shell untrusted']),
      (c) => (c.tuning.rateLimit.maxPerMinute = 0),
      (c) => (c.alertRouting.channel = 'MONITORING'),
      (c) => (c.alertRouting.target = 'other'),
      (c) => (c.alertRouting.runbook = 'other.md'),
      (c) => (c.alertRouting.severityDefault = 'SEV4'),
      (c) => (c.alertRouting.snsTopicArnEnv = 'OTHER_ENV'),
      (c) => (c.verification.deployJob = 'other-job'),
      (c) => (c.aggregatorRegistration.job = 'other-job'),
      (c) => (c.aggregatorRegistration.conditionalSkip.flag = 'OTHER'),
    ];
    for (const mutate of cases) {
      const config = clone(CONFIG);
      mutate(config);
      expect(validateConfig(config).length).toBeGreaterThan(0);
    }
    expect(validateConfig(null).join(' ')).toMatch(/object/);
  });
});

describe('deployment assets (tasks 1.2, 1.3, 1.4, 1.5)', () => {
  it('deploys Falco as a DaemonSet with modern eBPF and least-privileged caps', () => {
    expect(VALUES.driver.kind).toBe('modern_ebpf');
    expect(VALUES.driver.modernEbpf.leastPrivileged).toBe(true);
    expect(VALUES.controller.kind).toBe('daemonset');
    expect(VALUES.containerSecurityContext.privileged).toBe(false);
    expect(VALUES.containerSecurityContext.capabilities.add).toEqual(
      expect.arrayContaining(REQUIRED_KUBERNETES_CAPS)
    );
    expect(VALUES_TEXT).toMatch(/kernel >= 5\.8/i);
    expect(VALUES_TEXT).toMatch(/BTF/i);
  });

  it('provides a BTF check script using bpftool and /sys/kernel/btf/vmlinux', () => {
    const script = fs.readFileSync(
      path.join(ROOT, 'deploy', 'security', 'falco', 'check-btf.sh'),
      'utf8'
    );
    expect(script).toMatch(/bpftool feature probe kernel/);
    expect(script).toContain('/sys/kernel/btf/vmlinux');
    expect(script).toMatch(/ring[ _-]?buf/i);
    expect(script).toContain('FALCO_BTF_AVAILABLE=false');
    expect(script).toContain('FALCO_BTF_AVAILABLE=true');
    expect(script).toMatch(/ECS Fargate/i);
  });

  it('tunes the noisy rules and lowers priority to notice', () => {
    expect(VALUES.falco.priority).toBe('notice');
    expect(VALUES.falco.json_output).toBe(true);
    const custom = VALUES.customRules['tuned-rules.yaml'];
    expect(custom).toBeTruthy();
    for (const rule of REQUIRED_TUNED_RULES) {
      expect(custom).toContain(rule);
    }
    expect(custom).toMatch(/override:/);
    expect(custom).toMatch(/enabled:\s*false/);
  });

  it('routes Falco alerts to the RESPONSE channel through Falcosidekick SNS', () => {
    expect(VALUES.falcosidekick.enabled).toBe(true);
    expect(VALUES.falcosidekick.config.aws.sns.topicarn).toBe(
      '${INCIDENT_RESPONSE_SNS_TOPIC_ARN}'
    );
    expect(VALUES_TEXT).toMatch(/RESPONSE/);
    expect(VALUES_TEXT).toMatch(/docs\/runbooks\/incidents\/falco\.md/);
    const incident = JSON.parse(
      fs.readFileSync(
        path.join(ROOT, 'config', 'incident-response-alerting.json'),
        'utf8'
      )
    );
    expect(
      incident.runbooks.some(
        (entry) =>
          entry.alert === 'falco' &&
          entry.file === 'docs/runbooks/incidents/falco.md'
      )
    ).toBe(true);
    const runbook = fs.readFileSync(
      path.join(ROOT, 'docs', 'runbooks', 'incidents', 'falco.md'),
      'utf8'
    );
    expect(runbook).toMatch(/Falco/);
    expect(runbook).toMatch(/SEV1/);
  });
});

describe('conditional skip path (tasks 2.3)', () => {
  it('skips when BTF_AVAILABLE is false, absent or not literal true', () => {
    for (const btfAvailable of [
      false,
      undefined,
      null,
      '',
      'false',
      '0',
      'no',
    ]) {
      const result = evaluateActivation({ btfAvailable });
      expect(result).toEqual({
        kind: 'stage11-runtime-security-falco-activation',
        verdict: 'SKIPPED',
        active: false,
        skipped: true,
        reason: 'btf-absent',
      });
    }
  });

  it('activates only when BTF_AVAILABLE is literal true', () => {
    for (const btfAvailable of [true, 'true', 'TRUE', ' true ']) {
      const result = evaluateActivation({ btfAvailable });
      expect(result).toEqual({
        kind: 'stage11-runtime-security-falco-activation',
        verdict: 'PASS',
        active: true,
        skipped: false,
        reason: 'btf-available',
      });
    }
  });

  it('deploy job is conditionally skipped by BTF_AVAILABLE', () => {
    const job = DEPLOY.jobs['cd-stage11-runtime-security-falco'];
    expect(job).toBeTruthy();
    expect(String(job.if)).toBe("success() && vars.BTF_AVAILABLE == 'true'");
    expect(String(job.if)).toContain('BTF_AVAILABLE');
  });

  it('evaluates alert volume against the configured threshold', () => {
    expect(
      evaluateAlertVolume({ alertsPerHour: 30, maxAlertsPerHour: 60 })
    ).toMatchObject({ acceptable: true, reason: 'within-threshold' });
    expect(
      evaluateAlertVolume({ alertsPerHour: 60, maxAlertsPerHour: 60 })
    ).toMatchObject({ acceptable: true });
    expect(
      evaluateAlertVolume({ alertsPerHour: 61, maxAlertsPerHour: 60 })
    ).toMatchObject({ acceptable: false, reason: 'alert-volume-exceeded' });
    expect(
      evaluateAlertVolume({ alertsPerHour: -1, maxAlertsPerHour: 60 })
    ).toMatchObject({ acceptable: false, reason: 'invalid-alerts-per-hour' });
    expect(
      evaluateAlertVolume({ alertsPerHour: 10, maxAlertsPerHour: 0 })
    ).toMatchObject({
      acceptable: false,
      reason: 'invalid-max-alerts-per-hour',
    });
  });
});

describe('repository verification (tasks 1.1-1.5, 2.2)', () => {
  it('passes verify on the real repository', () => {
    const report = verifyRuntimeSecurityFalco({
      config: CONFIG,
      root: ROOT,
      now: NOW,
    });
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.errors).toEqual([]);
    expect(report.checks).toMatchObject({
      config: true,
      designDecision: true,
      valuesManifest: true,
      btfScript: true,
      alertRouting: true,
      tuning: true,
      documentation: true,
      traceability: true,
      pipeline: true,
      deployJob: true,
      skipPath: true,
      aggregatorRegistration: true,
    });
    expect(report.platform).toMatchObject({
      current: 'ecs-fargate',
      supportsEBPF: false,
      verdict: 'conditional-ADVISORY',
    });
    expect(report.btfVerification).toEqual({
      status: 'unverified-pending-real-node',
      result: 'not-run-on-fargate',
    });
    expect(report.alertRouting).toEqual({
      channel: 'RESPONSE',
      target: 'incident-response-alerting',
      runbook: 'docs/runbooks/incidents/falco.md',
    });
    expect(report.tuning).toEqual({
      status: 'unverified-pending-live-cluster',
      maxAlertsPerHour: 60,
    });
  });

  it('fails closed when required assets, docs or pipeline files are missing', () => {
    const dir = tmpDir();
    const missing = verifyRuntimeSecurityFalco({
      config: CONFIG,
      root: dir,
      now: NOW,
    });
    expect(missing.verdict).toBe('FAIL');
    expect(missing.checks.valuesManifest).toBe(false);
    expect(missing.checks.btfScript).toBe(false);
    expect(missing.checks.alertRouting).toBe(false);
    expect(missing.checks.documentation).toBe(false);
    expect(missing.checks.pipeline).toBe(false);
    expect(missing.checks.deployJob).toBe(false);

    const badConfig = clone(CONFIG);
    badConfig.platform.supportsEBPF = true;
    const bad = verifyRuntimeSecurityFalco({
      config: badConfig,
      root: ROOT,
      now: NOW,
    });
    expect(bad.verdict).toBe('FAIL');
    expect(bad.checks.config).toBe(false);

    expect(
      verifyRuntimeSecurityFalco({ config: CONFIG, root: ROOT, now: 'bad' })
        .verdict
    ).toBe('FAIL');
  });
});

describe('deploy wiring and documentation', () => {
  it('deploy job runs verify with setup-monorepo and uploads 90d evidence', () => {
    const job = DEPLOY.jobs['cd-stage11-runtime-security-falco'];
    expect(job.name).toMatch(/Stage 11: Runtime security Falco/);
    expect(job.permissions).toMatchObject({ contents: 'read' });
    const steps = job.steps;
    const runText = steps.map((s) => String(s.run || '')).join('\n');
    expect(runText).toMatch(/set -euo pipefail/);
    expect(runText).toMatch(
      /node scripts\/ci\/runtime-security-falco\.mjs verify/
    );
    expect(runText).toMatch(/config\/runtime-security-falco\.json/);
    expect(
      steps.some(
        (s) =>
          s.uses?.startsWith('actions/upload-artifact@') &&
          String(s.with?.name || '').includes(
            'evidence-stage11-runtime-security-falco-${{ github.run_id }}'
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

  it('documents platform N/A, BTF, caps, tuning, routing and skip path', () => {
    const doc = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'stage11-runtime-security-falco.md'),
      'utf8'
    );
    expect(doc).toMatch(/ECS Fargate/i);
    expect(doc).toMatch(/N\/A/);
    expect(doc).toMatch(/conditional-ADVISORY/i);
    expect(doc).toMatch(/modern eBPF/i);
    expect(doc).toMatch(/5\.8/);
    expect(doc).toMatch(/bpftool/);
    expect(doc).toContain('/sys/kernel/btf/vmlinux');
    for (const cap of REQUIRED_CAPABILITIES) {
      expect(doc).toContain(cap);
    }
    expect(doc).toMatch(/tuning|ruidos/i);
    expect(doc).toMatch(/unverified|sin verificar|pendiente/i);
    expect(doc).toMatch(/RESPONSE/);
    expect(doc).toContain('docs/runbooks/incidents/falco.md');
    expect(doc).toContain('BTF_AVAILABLE');
    expect(doc).toMatch(/skip|salta/i);
    const pipeline = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'ci-cd-pipeline-empresarial.md'),
      'utf8'
    );
    expect(pipeline).toContain(PIPELINE_MARK);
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

  it('verify writes a PASS report and exits 0', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'verify.json');
    const result = runCli([
      'verify',
      '--config',
      DEFAULT_CONFIG_PATH,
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
  });

  it('activation handles BTF_AVAILABLE true/false and exits 0 for SKIPPED', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'activation.json');
    let result = runCli([
      'activation',
      '--btf-available',
      'false',
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/SKIPPED/);
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).skipped).toBe(true);

    result = runCli([
      'activation',
      '--btf-available',
      'true',
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/PASS/);
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).active).toBe(true);
  });

  it('exits 1 on FAIL and 2 on bad args/files', () => {
    const dir = tmpDir();
    const badConfig = clone(CONFIG);
    badConfig.verdict = 'BLOCKING';
    const badPath = path.join(dir, 'bad.json');
    fs.writeFileSync(badPath, JSON.stringify(badConfig));
    expect(runCli(['verify', '--config', badPath]).status).toBe(1);
    expect(
      runCli(['verify', '--config', path.join(dir, 'missing.json')]).status
    ).toBe(2);
    expect(runCli(['verify', '--now', 'bad']).status).toBe(2);
    expect(runCli(['activation']).status).toBe(2);
    expect(runCli(['activation', '--btf-available', 'maybe']).status).toBe(2);
    expect(runCli(['unknown']).status).toBe(2);
  });
});
