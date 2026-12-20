import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_ADR_PATH,
  MIN_AWS_LB_CONTROLLER_VERSION,
  REPORT_KIND,
  REQUIRED_ELB_PERMISSIONS,
  compareVersions,
  evaluateAdrStatus,
  evaluateGate,
  validateAlbController,
} from './stage10-traffic-router.mjs';

const CLI = fileURLToPath(
  new URL('./stage10-traffic-router.mjs', import.meta.url)
);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const deploy = parse(
  fs.readFileSync(path.join(ROOT, '.github/workflows/deploy.yml'), 'utf8')
);
const adrText = fs.readFileSync(path.join(ROOT, DEFAULT_ADR_PATH), 'utf8');
const NOW = new Date('2026-12-20T10:00:00Z');

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempDir(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'traffic-router-'));
  createdDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(
      path.join(dir, name),
      typeof content === 'string' ? content : JSON.stringify(content, null, 2)
    );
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
        STAGE10_TRAFFIC_ROUTER: '',
        STAGE10_ALB_STATUS: '',
        STAGE10_GATEWAY_API_READY: '',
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

function healthyAlb(overrides = {}) {
  return {
    controllerVersion: '1.1.5',
    targetType: 'ip',
    awsRegion: 'us-east-1',
    permissions: [...REQUIRED_ELB_PERMISSIONS],
    targetGroup: {
      arn: 'arn:aws:elasticloadbalancing:us-east-1:1:targetgroup/project-one/abc',
      state: 'healthy',
      healthyTargets: 4,
      totalTargets: 4,
    },
    ...overrides,
  };
}

describe('ALB blocking path (task 1.2, D1, D3, task 2.1)', () => {
  it('uses AWS LB Controller >= 1.1.5 as the minimum version', () => {
    expect(MIN_AWS_LB_CONTROLLER_VERSION).toBe('1.1.5');
    expect(compareVersions('1.1.5', '1.1.5')).toBe(0);
    expect(compareVersions('1.2.0', '1.1.5')).toBe(1);
    expect(compareVersions('1.1.4', '1.1.5')).toBe(-1);
    expect(compareVersions('v2.0.0', '1.1.5')).toBe(1);
  });

  it('requires DescribeTargetGroups and DescribeTargetHealth permissions', () => {
    expect(REQUIRED_ELB_PERMISSIONS).toEqual([
      'elasticloadbalancing:DescribeTargetGroups',
      'elasticloadbalancing:DescribeTargetHealth',
    ]);
  });

  it('passes with a healthy ALB target group (task 2.1)', () => {
    const result = validateAlbController(healthyAlb());
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.checks).toEqual({
      version: true,
      ipMode: true,
      awsRegion: true,
      elbPermissions: true,
      targetGroupHealthy: true,
    });
    expect(result.controllerVersion).toBe('1.1.5');
  });

  it('accepts the object form of ELB permissions', () => {
    const result = validateAlbController(
      healthyAlb({
        permissions: {
          'elasticloadbalancing:DescribeTargetGroups': true,
          'elasticloadbalancing:DescribeTargetHealth': true,
        },
      })
    );
    expect(result.ok).toBe(true);
  });

  it('fails closed when the controller version is below 1.1.5', () => {
    const result = validateAlbController(
      healthyAlb({ controllerVersion: '1.0.9' })
    );
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('< 1.1.5');
  });

  it('fails closed when targetType is not IP mode or region is missing', () => {
    const nonIp = validateAlbController(healthyAlb({ targetType: 'instance' }));
    expect(nonIp.ok).toBe(false);
    expect(nonIp.errors.join(' ')).toContain('IP mode');
    const noRegion = validateAlbController(healthyAlb({ awsRegion: '' }));
    expect(noRegion.ok).toBe(false);
    expect(noRegion.errors.join(' ')).toContain('--aws-region');
  });

  it('fails closed when ELB read permissions are missing', () => {
    const missingOne = validateAlbController(
      healthyAlb({
        permissions: ['elasticloadbalancing:DescribeTargetGroups'],
      })
    );
    expect(missingOne.ok).toBe(false);
    expect(missingOne.errors.join(' ')).toContain('DescribeTargetHealth');
    const none = validateAlbController(healthyAlb({ permissions: [] }));
    expect(none.ok).toBe(false);
    expect(none.errors.join(' ')).toContain('permisos ELB de lectura');
  });

  it('fails closed when the target group is not healthy', () => {
    for (const targetGroup of [
      { state: 'unhealthy', healthyTargets: 1, totalTargets: 4 },
      { state: 'healthy', healthyTargets: 2, totalTargets: 4 },
      { state: 'draining', healthyTargets: 0, totalTargets: 0 },
      null,
    ]) {
      const result = validateAlbController(healthyAlb({ targetGroup }));
      expect(result.ok).toBe(false);
      expect(result.errors.join(' ')).toMatch(/target group|targetGroup/);
    }
  });

  it('fails closed when alb-status is missing or invalid', () => {
    expect(validateAlbController(null).ok).toBe(false);
    expect(validateAlbController('nope').ok).toBe(false);
  });
});

describe('ADR decision ALB vs Gateway API (task 1.3, D2, D5)', () => {
  it('parses an accepted ADR selecting ALB', () => {
    const adr = evaluateAdrStatus({ adrText });
    expect(adr.closed).toBe(true);
    expect(adr.status).toBe('accepted');
    expect(adr.selected).toBe('alb');
  });

  it('treats a proposed ADR or an ADR selecting Gateway API', () => {
    expect(
      evaluateAdrStatus({
        adrText: '- Status: Proposed\n- Decision: ALB',
      })
    ).toEqual({ closed: false, status: 'proposed', selected: 'alb' });
    const gateway = evaluateAdrStatus({
      adrText: 'Status: Accepted\nDecision: Gateway API',
    });
    expect(gateway.closed).toBe(true);
    expect(gateway.selected).toBe('gateway-api');
  });

  it('keeps Gateway API advisory until an accepted ADR selects it', () => {
    const withAlbAdr = evaluateGate({
      router: 'gateway-api',
      adrText,
      now: NOW,
    });
    expect(withAlbAdr.kind).toBe(REPORT_KIND);
    expect(withAlbAdr.verdict).toBe('ADVISORY');
    expect(withAlbAdr.gateway.blocking).toBe(false);
    expect(withAlbAdr.warnings.join(' ')).toContain('advisory');

    const noAdr = evaluateGate({
      router: 'gateway-api',
      adrText: '',
      now: NOW,
    });
    expect(noAdr.verdict).toBe('ADVISORY');
    expect(noAdr.warnings.join(' ')).toContain('pendiente');
  });

  it('becomes blocking when an accepted ADR selects Gateway API', () => {
    const gatewayAdr = 'Status: Accepted\nDecision: Gateway API';
    const ready = evaluateGate({
      router: 'gateway-api',
      adrText: gatewayAdr,
      gatewayReady: true,
      now: NOW,
    });
    expect(ready.verdict).toBe('PASS');
    expect(ready.gateway.blocking).toBe(true);
    const notReady = evaluateGate({
      router: 'gateway-api',
      adrText: gatewayAdr,
      gatewayReady: false,
      now: NOW,
    });
    expect(notReady.verdict).toBe('FAIL');
  });
});

describe('evaluateGate (tasks 1.1, 1.4, 2.1)', () => {
  it('returns N/A best-effort mode without a router (task 1.4)', () => {
    const result = evaluateGate({ router: 'auto', albStatus: null, now: NOW });
    expect(result.verdict).toBe('N/A');
    expect(result.router.mode).toBe('none');
    expect(result.bestEffort).toEqual({
      byReplica: true,
      documented: true,
      note: 'ver docs/ci-cd/stage10-traffic-router.md §3',
    });
    expect(result.warnings.join(' ')).toContain('best-effort');
  });

  it('passes ALB blocking path with healthy target group', () => {
    const result = evaluateGate({
      router: 'alb',
      albStatus: healthyAlb(),
      adrText,
      now: NOW,
    });
    expect(result.verdict).toBe('PASS');
    expect(result.router.mode).toBe('alb');
    expect(result.alb.checks.targetGroupHealthy).toBe(true);
  });

  it('auto selects ALB when alb-status is provided', () => {
    const result = evaluateGate({
      router: 'auto',
      albStatus: healthyAlb(),
      adrText,
      now: NOW,
    });
    expect(result.router.mode).toBe('alb');
    expect(result.verdict).toBe('PASS');
  });

  it('fails ALB when alb-status is missing (fail-closed)', () => {
    const result = evaluateGate({ router: 'alb', albStatus: null, now: NOW });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('alb-status ausente');
  });

  it('fails on an invalid router value', () => {
    const result = evaluateGate({ router: 'istio', now: NOW });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('router invalido');
  });
});

describe('CLI', () => {
  it('returns N/A exit 0 without router and writes the report', () => {
    const dir = tempDir();
    const out = path.join(dir, 'router.json');
    const result = runCli(['--out', out]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('N/A');
    expect(report.router.mode).toBe('none');
  });

  it('passes ALB with a healthy status file (task 2.1)', () => {
    const dir = tempDir({ 'alb.json': healthyAlb() });
    const out = path.join(dir, 'router.json');
    const result = runCli([
      '--router',
      'alb',
      '--alb-status',
      path.join(dir, 'alb.json'),
      '--out',
      out,
    ]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('PASS');
    expect(report.alb.checks.targetGroupHealthy).toBe(true);
  });

  it('fails ALB with an old controller or missing permissions', () => {
    const dir = tempDir({
      'alb.json': healthyAlb({
        controllerVersion: '1.0.0',
        permissions: [],
      }),
    });
    const out = path.join(dir, 'router.json');
    const result = runCli([
      '--router',
      'alb',
      '--alb-status',
      path.join(dir, 'alb.json'),
      '--out',
      out,
    ]);
    expect(result.code).toBe(1);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('FAIL');
    expect(report.errors.join(' ')).toContain('permisos ELB');
  });

  it('fails closed when router=alb and no alb-status is given', () => {
    const dir = tempDir();
    const out = path.join(dir, 'router.json');
    const result = runCli([
      '--router',
      'alb',
      '--alb-status',
      '',
      '--out',
      out,
    ]);
    expect(result.code).toBe(1);
  });

  it('keeps Gateway API advisory (exit 0) with the accepted ALB ADR', () => {
    const dir = tempDir();
    const out = path.join(dir, 'router.json');
    const result = runCli(['--router', 'gateway-api', '--out', out]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('ADVISORY');
    expect(report.adr.selected).toBe('alb');
  });

  it('reads the router mode from the environment', () => {
    const dir = tempDir({ 'alb.json': healthyAlb() });
    const out = path.join(dir, 'router.json');
    const result = runCli(['--out', out], {
      STAGE10_TRAFFIC_ROUTER: 'alb',
      STAGE10_ALB_STATUS: JSON.stringify(healthyAlb()),
    });
    expect(result.code).toBe(0);
    expect(result.output).toContain('router=alb');
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('PASS');
  });

  it('fails closed when alb-status JSON is invalid', () => {
    const dir = tempDir();
    const out = path.join(dir, 'router.json');
    const result = runCli([
      '--router',
      'alb',
      '--alb-status',
      '{not-json',
      '--out',
      out,
    ]);
    expect(result.code).toBe(1);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('FAIL');
  });
});

describe('wiring en deploy.yml y docs (tasks 1.1, 1.3, 1.4)', () => {
  it('replaces the placeholder with the real job gated by canary-strategy (task 1.1)', () => {
    const job = deploy.jobs['cd-stage10-traffic-router'];
    expect(job).toBeTruthy();
    expect(String(job.name)).not.toContain('placeholder');
    expect(job.needs).toEqual(['cd-stage10-canary-strategy']);
    expect(job.if).toBe('success()');
    expect(job.permissions).toMatchObject({ contents: 'read' });
    const step = job.steps.find(
      (item) =>
        typeof item.run === 'string' &&
        item.run.includes('scripts/ci/stage10-traffic-router.mjs')
    );
    expect(step).toBeTruthy();
    expect(step.env.STAGE10_TRAFFIC_ROUTER).toContain(
      'vars.STAGE10_TRAFFIC_ROUTER'
    );
    expect(step.env.STAGE10_ALB_STATUS).toContain('vars.STAGE10_ALB_STATUS');
    const upload = job.steps.find((item) =>
      String(item.uses ?? '').startsWith('actions/upload-artifact@')
    );
    expect(upload?.with?.name).toBe(
      'evidence-stage10-traffic-router-${{ github.run_id }}'
    );
    expect(upload?.with?.['retention-days']).toBe(90);
  });

  it('keeps canary analysis wired after the router and membership in stage10-deploy-strategy', () => {
    expect(deploy.jobs['cd-stage10-canary-analysis-rollback'].needs).toEqual([
      'cd-stage10-traffic-router',
    ]);
    expect(deploy.jobs['stage10-deploy-strategy'].needs).toContain(
      'cd-stage10-traffic-router'
    );
    expect(deploy.jobs['deploy-production'].needs).not.toContain(
      'cd-stage10-traffic-router'
    );
  });

  it('records the ALB vs Gateway API decision in ADR-0001 (task 1.3)', () => {
    const adr = evaluateAdrStatus({ adrText });
    expect(adr.closed).toBe(true);
    expect(adr.selected).toBe('alb');
    expect(adrText).toContain('Gateway API remains advisory');
  });

  it('documents the best-effort mode without a router (task 1.4)', () => {
    const doc = fs.readFileSync(
      path.join(ROOT, 'docs/ci-cd/stage10-traffic-router.md'),
      'utf8'
    );
    expect(doc).toContain('best-effort');
    expect(doc).toContain('por replica');
  });
});
