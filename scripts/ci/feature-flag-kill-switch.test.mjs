import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  AUDIT_KIND,
  DEFAULT_AUDIT_OUT_PATH,
  REPORT_KIND,
  createAuditEntry,
  validateKillSwitchConfig,
  verifyKillSwitch,
} from './feature-flag-kill-switch.mjs';
import { validateRegistry } from './feature-flag-registry.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CLI = path.join(ROOT, 'scripts', 'ci', 'feature-flag-kill-switch.mjs');
const CONFIG = JSON.parse(
  fs.readFileSync(
    path.join(ROOT, 'config', 'feature-flag-kill-switch.json'),
    'utf8'
  )
);
const WORKFLOW_TEXT = fs.readFileSync(
  path.join(ROOT, '.github', 'workflows', 'feature-flag-kill-switch.yml'),
  'utf8'
);
const WORKFLOW = parse(WORKFLOW_TEXT);
const NOW = new Date('2026-12-20T12:00:00Z');

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs)
    fs.rmSync(dir, { recursive: true, force: true });
});

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-kill-switch-'));
  createdDirs.push(dir);
  return dir;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function registryFlag(overrides = {}) {
  return {
    name: 'FEATURE_SAMPLE',
    type: 'ops',
    owner: '@platform',
    description: 'Flag de ejemplo',
    createdAt: '2026-12-01',
    expiresAt: null,
    ...overrides,
  };
}

describe('provider selection and decision (task 1.1)', () => {
  it('selects LaunchDarkly Developer as default with Unleash OSS fallback', () => {
    expect(validateKillSwitchConfig(CONFIG)).toEqual([]);
    expect(CONFIG.provider.selected).toBe('launchdarkly');
    expect(CONFIG.provider.plan).toBe('Developer');
    expect(CONFIG.provider.fallback).toBe('unleash-oss');
    expect(CONFIG.provider.decision).toMatch(/ADR-001/);
    expect(CONFIG.provider.decision).toMatch(/LaunchDarkly Developer/);
    expect(CONFIG.provider.decision).toMatch(/Unleash OSS/);
    expect(CONFIG.provider.decision).toMatch(/Pregunta abierta/);
  });

  it('rejects invalid provider decisions and config', () => {
    for (const [mutate, expected] of [
      [(c) => (c.provider.selected = 'flagsmith'), /provider\.selected/],
      [(c) => (c.provider.fallback = 'none'), /unleash-oss/],
      [(c) => (c.provider.decision = ''), /decision/],
      [
        (c) => (c.provider.environments = ['staging']),
        /development|production/,
      ],
      [
        (c) => (c.provider.limits.serviceConnections = 10),
        /serviceConnections/,
      ],
      [(c) => (c.provider.limits.clientMau = 5000), /clientMau/],
      [(c) => (c.provider.limits.projects = 2), /projects must be 1/],
      [(c) => (c.provider.upgrade.plan = 'Developer'), /Foundation/],
      [(c) => (c.provider.unleashFallback.license = 'MIT'), /AGPL-3\.0/],
      [
        (c) => (c.provider.unleashFallback.licenseReviewRequired = false),
        /licenseReviewRequired/,
      ],
      [
        (c) => (c.provider.unleashFallback.environments = 3),
        /environments must be 2/,
      ],
      [(c) => (c.provider.unleashFallback.flags = 100), /flags must be 5000/],
      [
        (c) => (c.provider.secrets.serverSdkKeyNeverClient = false),
        /serverSdkKeyNeverClient/,
      ],
      [
        (c) => (c.provider.permissions.leastPrivilege = false),
        /leastPrivilege/,
      ],
      [
        (c) => (c.provider.permissions.allowedToggleRoles = []),
        /allowedToggleRoles/,
      ],
      [(c) => (c.gating.failClosedDefault = false), /failClosedDefault/],
      [(c) => (c.gating.criticalFlagsRule = ''), /criticalFlagsRule/],
    ]) {
      const bad = clone(CONFIG);
      mutate(bad);
      expect(validateKillSwitchConfig(bad).join(' ')).toMatch(expected);
    }
    expect(validateKillSwitchConfig(null).join(' ')).toMatch(/object/);
  });
});

describe('growth limits and upgrade (task 1.5)', () => {
  it('documents Developer limits (5 connections, 1k MAU, 3 envs) and Foundation upgrade', () => {
    expect(CONFIG.provider.limits).toMatchObject({
      projects: 1,
      environments: 3,
      serviceConnections: 5,
      clientMau: 1000,
      flags: 'unlimited',
    });
    expect(CONFIG.provider.upgrade.plan).toBe('Foundation');
    expect(CONFIG.provider.upgrade.note).toMatch(
      /5 conexiones|5 service connections/i
    );
    expect(CONFIG.provider.upgrade.note).toMatch(/Unleash OSS/);
    expect(CONFIG.provider.unleashFallback.environments).toBe(2);
    expect(CONFIG.provider.unleashFallback.flags).toBe(5000);
  });
});

describe('audit log availability verification (task 1.6)', () => {
  it('records LaunchDarkly Developer audit availability/retention and local fallback', () => {
    const audit = CONFIG.provider.audit;
    expect(audit.providerChangeHistory).toMatchObject({
      available: true,
      retentionDays: 30,
      verifiedAt: '2026-12-20',
    });
    expect(audit.providerChangeHistory.sources.join(' ')).toMatch(
      /launchdarkly\.com/
    );
    expect(audit.fallback.workflow).toBe(
      '.github/workflows/feature-flag-kill-switch.yml'
    );
    expect(audit.fallback.retentionDays).toBeGreaterThanOrEqual(90);
    for (const field of [
      'actor',
      'timestamp',
      'reason',
      'flag',
      'environment',
    ]) {
      expect(audit.fallback.fields).toContain(field);
    }
  });

  it('rejects audit config without verification or fallback', () => {
    for (const [mutate, expected] of [
      [
        (c) => (c.provider.audit.providerChangeHistory.available = false),
        /available/,
      ],
      [
        (c) => (c.provider.audit.providerChangeHistory.retentionDays = 90),
        /retentionDays/,
      ],
      [(c) => (c.provider.audit.providerChangeHistory.sources = []), /sources/],
      [
        (c) => (c.provider.audit.fallback.retentionDays = 30),
        /fallback\.retentionDays/,
      ],
      [(c) => (c.provider.audit.fallback.fields = ['actor']), /fields/],
    ]) {
      const bad = clone(CONFIG);
      mutate(bad);
      expect(validateKillSwitchConfig(bad).join(' ')).toMatch(expected);
    }
  });
});

describe('registry critical-flag fallback policy (ADR-002)', () => {
  const registry = (flags) => ({ flags });

  it('accepts non-critical flags without fallback and critical flags with explicit fallback', () => {
    expect(
      validateRegistry(registry([registryFlag()]), { now: NOW }).errors
    ).toEqual([]);
    expect(
      validateRegistry(
        registry([registryFlag({ critical: true, fallback: 'fail-open' })]),
        { now: NOW }
      ).errors
    ).toEqual([]);
    expect(
      validateRegistry(
        registry([
          registryFlag({ critical: true, fallback: 'cached-last-known-good' }),
        ]),
        { now: NOW }
      ).errors
    ).toEqual([]);
  });

  it('fails critical flags without fail-open/cached fallback and invalid modes', () => {
    const noFallback = validateRegistry(
      registry([registryFlag({ critical: true })]),
      { now: NOW }
    );
    expect(noFallback.errors.join(' ')).toMatch(/ADR-002/);

    const closed = validateRegistry(
      registry([registryFlag({ critical: true, fallback: 'fail-closed' })]),
      { now: NOW }
    );
    expect(closed.errors.join(' ')).toMatch(
      /fail-open o cached-last-known-good/
    );

    const invalid = validateRegistry(
      registry([registryFlag({ fallback: 'always-on' })]),
      { now: NOW }
    );
    expect(invalid.errors.join(' ')).toMatch(/fallback/);

    const badCritical = validateRegistry(
      registry([registryFlag({ critical: 'yes' })]),
      { now: NOW }
    );
    expect(badCritical.errors.join(' ')).toMatch(/critical/);
  });
});

describe('verify: gating, permissions, blocking path, wiring', () => {
  it('passes against the real repository files', () => {
    const report = verifyKillSwitch({ config: CONFIG, root: ROOT, now: NOW });
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.errors).toEqual([]);
    expect(report.checks).toMatchObject({
      config: true,
      providerDecision: true,
      growthLimits: true,
      audit: true,
      permissions: true,
      serverGating: true,
      serverWiring: true,
      workflow: true,
      registryFallback: true,
      blockingPath: true,
    });
    expect(report.provider).toBe('launchdarkly');
    expect(report.auditRetentionDays).toBe(30);
  });

  it('fails when server gating, wiring, workflow, or registry fallback are missing', () => {
    const report = verifyKillSwitch({
      config: CONFIG,
      root: tmpDir(),
      now: NOW,
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.errors.join(' ')).toMatch(/check failed: serverGating/);
    expect(report.errors.join(' ')).toMatch(/check failed: serverWiring/);
    expect(report.checks.workflow).toBe(false);
    expect(report.checks.registryFallback).toBe(false);
  });

  it('fails invalid config and blocking path', () => {
    const bad = clone(CONFIG);
    bad.blockingEnforcement.path = 'review by email';
    const report = verifyKillSwitch({ config: bad, root: ROOT, now: NOW });
    expect(report.verdict).toBe('FAIL');
    expect(report.checks.blockingPath).toBe(false);
    expect(report.errors.join(' ')).toMatch(/release-readiness|manual gate/);
  });
});

describe('audit entry (task 1.4)', () => {
  it('creates an audit entry with actor, timestamp, reason, flag, environment', () => {
    const result = createAuditEntry({
      config: CONFIG,
      flag: 'FEATURE_CHECKOUT',
      enabled: 'false',
      environment: 'production',
      actor: '  operator-1  ',
      reason: '  Kill-switch por incidente INC-42  ',
      runId: '12345',
      now: NOW,
    });
    expect(result.ok).toBe(true);
    expect(result.entry.kind).toBe(AUDIT_KIND);
    expect(result.entry.generatedAt).toBe(NOW.toISOString());
    expect(result.entry.audit).toEqual({
      action: 'toggle-off',
      flag: 'FEATURE_CHECKOUT',
      enabled: false,
      environment: 'production',
      actor: 'operator-1',
      timestamp: NOW.toISOString(),
      reason: 'Kill-switch por incidente INC-42',
      provider: 'launchdarkly',
      runId: '12345',
      source: 'workflow_dispatch',
      noRedeploy: true,
    });

    const on = createAuditEntry({
      config: CONFIG,
      flag: 'FEATURE_CHECKOUT',
      enabled: true,
      environment: 'staging',
      actor: 'operator-2',
      reason: 'Reactivar tras verificar fix',
      provider: 'unleash',
    });
    expect(on.entry.audit.action).toBe('toggle-on');
    expect(on.entry.audit.provider).toBe('unleash');
    expect(on.entry.audit.enabled).toBe(true);
  });

  it('rejects invalid flag, enabled, environment, actor, reason, provider or now', () => {
    const base = {
      config: CONFIG,
      flag: 'FEATURE_CHECKOUT',
      enabled: false,
      environment: 'staging',
      actor: 'operator',
      reason: 'motivo valido',
      now: NOW,
    };
    for (const [overrides, expected] of [
      [{ flag: 'checkout' }, /FEATURE_<NAME>/],
      [{ enabled: 'maybe' }, /enabled/],
      [{ environment: 'development' }, /environment/],
      [{ actor: '  ' }, /actor/],
      [{ reason: 'no' }, /reason/],
      [{ provider: 'other' }, /provider/],
      [{ now: 'bad' }, /now/],
    ]) {
      const result = createAuditEntry({ ...base, ...overrides });
      expect(result.ok).toBe(false);
      expect(result.errors.join(' ')).toMatch(expected);
    }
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

  it('verify writes the report on PASS and exits 0', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'verify.json');
    const result = runCli(['verify', '--now', NOW.toISOString(), '--out', out]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/PASS/);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.generatedAt).toBe(NOW.toISOString());
  });

  it('verify exits 1 on FAIL and 2 on bad args/files', () => {
    const dir = tmpDir();
    const bad = clone(CONFIG);
    bad.gating.failClosedDefault = false;
    const badPath = path.join(dir, 'bad.json');
    fs.writeFileSync(badPath, JSON.stringify(bad));
    expect(
      runCli(['verify', '--config', badPath, '--now', NOW.toISOString()]).status
    ).toBe(1);
    expect(
      runCli(['verify', '--config', path.join(dir, 'missing.json')]).status
    ).toBe(2);
    expect(runCli(['verify', '--now', 'bad']).status).toBe(2);
    expect(runCli(['unknown']).status).toBe(2);
  });

  it('audit writes the audit entry and exits 0', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'audit.json');
    const result = runCli([
      'audit',
      '--flag',
      'FEATURE_CHECKOUT',
      '--enabled',
      'false',
      '--environment',
      'production',
      '--actor',
      'operator-1',
      '--reason',
      'Kill-switch por incidente INC-42',
      '--run-id',
      '999',
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(AUDIT_KIND);
    expect(report.audit).toMatchObject({
      action: 'toggle-off',
      flag: 'FEATURE_CHECKOUT',
      environment: 'production',
      actor: 'operator-1',
      runId: '999',
    });
    expect(DEFAULT_AUDIT_OUT_PATH).toContain('feature-flag-toggle-audit.json');
  });

  it('audit exits 2 on missing or invalid inputs', () => {
    expect(runCli(['audit']).status).toBe(2);
    expect(
      runCli([
        'audit',
        '--flag',
        'bad',
        '--enabled',
        'false',
        '--environment',
        'staging',
        '--actor',
        'op',
        '--reason',
        'motivo',
      ]).status
    ).toBe(2);
    expect(
      runCli([
        'audit',
        '--flag',
        'FEATURE_X',
        '--enabled',
        'false',
        '--environment',
        'production',
        '--actor',
        'op',
        '--reason',
        'motivo válido',
        '--now',
        'bad',
      ]).status
    ).toBe(2);
  });
});

describe('workflow wiring', () => {
  it('is dispatch-only with manual environment and audit gate', () => {
    expect(Object.keys(WORKFLOW.on)).toEqual(['workflow_dispatch']);
    const inputs = WORKFLOW.on.workflow_dispatch.inputs;
    expect(inputs.environment.type).toBe('choice');
    expect(inputs.environment.options).toEqual(['staging', 'production']);
    expect(inputs.flag.required).toBe(true);
    expect(inputs.enabled.type).toBe('boolean');
    expect(inputs.reason.required).toBe(true);
    const job = WORKFLOW.jobs['feature-flag-toggle'];
    expect(job).toBeTruthy();
    expect(job.if).toBe("vars.FEATURE_FLAG_KILL_SWITCH_ENABLED == 'true'");
    expect(job.environment).toBe('${{ inputs.environment }}');
    expect(job.permissions).toMatchObject({ contents: 'read' });
  });

  it('audits the toggle, applies LaunchDarkly toggle, and uploads evidence', () => {
    const job = WORKFLOW.jobs['feature-flag-toggle'];
    const steps = job.steps;
    const runText = steps.map((s) => String(s.run || '')).join('\n');
    expect(runText).toMatch(/feature-flag-kill-switch\.mjs audit/);
    expect(runText).toMatch(/--actor "\$\{\{ github\.actor \}\}"/);
    expect(runText).toMatch(/curl -fsS -X PATCH/);
    expect(runText).toMatch(/app\.launchdarkly\.com\/api\/v2\/flags/);
    expect(runText).toMatch(/LAUNCHDARKLY_API_TOKEN/);
    expect(runText).toMatch(/LAUNCHDARKLY_PROJECT_KEY/);
    expect(runText).toMatch(/fail-closed/);
    expect(runText).toMatch(/Proveedor \$\{PROVIDER\} \(fallback\)/);
    expect(
      steps.some(
        (s) =>
          s.uses?.startsWith('actions/upload-artifact@') &&
          String(s.with?.name || '').includes(
            'evidence-feature-flag-toggle-${{ github.run_id }}'
          ) &&
          s.if === 'always()' &&
          s.with?.['retention-days'] === 90
      )
    ).toBe(true);
  });
});

describe('server code and docs', () => {
  it('server exports live adapters and bin uses initFeatureFlagsFromEnv', () => {
    const server = fs.readFileSync(
      path.join(ROOT, 'apps', 'server', 'src', 'config', 'feature-flags.ts'),
      'utf8'
    );
    expect(server).toMatch(/export async function createLiveFeatureFlags/);
    expect(server).toMatch(/export function createLaunchDarklyProvider/);
    expect(server).toMatch(/export function createUnleashProvider/);
    expect(server).toMatch(/export async function initFeatureFlagsFromEnv/);
    expect(server).toMatch(/fail-closed/);
    expect(server).toMatch(/cached-last-known-good/);
    const bin = fs.readFileSync(
      path.join(ROOT, 'apps', 'server', 'src', 'bin', 'index.ts'),
      'utf8'
    );
    expect(bin).toMatch(/initFeatureFlagsFromEnv/);
    expect(bin).not.toMatch(/initFeatureFlags\(\)/);
  });

  it('documentation covers provider decision, fail-closed, audit fallback, permissions, blocking path', () => {
    const doc = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'stage11-feature-flag-kill-switch.md'),
      'utf8'
    );
    expect(doc).toMatch(/LaunchDarkly Developer/);
    expect(doc).toMatch(/Unleash OSS/);
    expect(doc).toMatch(/ADR-001/);
    expect(doc).toMatch(/ADR-002/);
    expect(doc).toMatch(/fail-closed/i);
    expect(doc).toMatch(/fail-open/);
    expect(doc).toMatch(/cached-last-known-good/);
    expect(doc).toMatch(/5 conexiones|5 service connections/i);
    expect(doc).toMatch(/1k MAU|1000 MAU|1,000/i);
    expect(doc).toMatch(/Foundation/);
    expect(doc).toMatch(/AGPL-3\.0/);
    expect(doc).toMatch(/30 d[ií]as|30 days/i);
    expect(doc).toMatch(/polling|30 s/i);
    expect(doc).toMatch(/sin redeploy|without redeploy/i);
    expect(doc).toMatch(/release-readiness/);
    expect(doc).toMatch(/manual gate|gate manual/i);
    expect(doc).toMatch(/excluded|excluido/i);
  });

  it('marks the pipeline box exists and stays out of deploy.yml', () => {
    const pipeline = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'ci-cd-pipeline-empresarial.md'),
      'utf8'
    );
    expect(pipeline).toMatch(
      /cd-stage11-feature-flag-kill-switch \[BLOCKING, flags prod\] \(exists\)/
    );
    const deploy = fs.readFileSync(
      path.join(ROOT, '.github', 'workflows', 'deploy.yml'),
      'utf8'
    );
    expect(deploy).not.toMatch(/feature-flag-kill-switch/);
  });
});
