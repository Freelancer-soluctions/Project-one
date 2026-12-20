import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse, parseAllDocuments } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_MANIFEST_DIR,
  DEFAULT_REGISTRY_PATH,
  REPORT_KIND,
  evaluateGate,
  evaluateRegistry,
  evaluateRollouts,
  evaluateRouter,
} from './stage10-canary-strategy.mjs';

const CLI = fileURLToPath(
  new URL('./stage10-canary-strategy.mjs', import.meta.url)
);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const deploy = parse(
  fs.readFileSync(path.join(ROOT, '.github/workflows/deploy.yml'), 'utf8')
);
const registry = JSON.parse(
  fs.readFileSync(path.join(ROOT, DEFAULT_REGISTRY_PATH), 'utf8')
);

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function loadManifestDocs(dir = DEFAULT_MANIFEST_DIR) {
  const abs = path.join(ROOT, dir);
  const docs = [];
  for (const name of fs.readdirSync(abs).sort()) {
    if (!/\.(ya?ml|json)$/i.test(name)) continue;
    const parsed = parseAllDocuments(
      fs.readFileSync(path.join(abs, name), 'utf8')
    );
    for (const doc of parsed) {
      if (Array.isArray(doc.errors) && doc.errors.length > 0) {
        throw doc.errors[0];
      }
      docs.push(doc.toJS());
    }
  }
  return docs;
}

function tempRoot(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canary-strategy-'));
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
      env: { ...process.env, ...env },
    });
    return { code: 0, output: stdout.toString() };
  } catch (error) {
    return {
      code: error.status,
      output: `${error.stdout?.toString() ?? ''}${error.stderr?.toString() ?? ''}`,
    };
  }
}

describe('registro de estrategia por servicio (task 1.3)', () => {
  it('accepts the versioned registry with canary as default', () => {
    const result = evaluateRegistry({ registry, rootDir: ROOT });
    expect(result.status).toBe('PASS');
    expect(result.defaultStrategy).toBe('canary');
    expect(result.services).toEqual([
      {
        service: 'project-one-api',
        strategy: 'canary',
        adr: null,
        source: 'registered',
      },
    ]);
  });

  it('fails closed when the default strategy is not canary', () => {
    const result = evaluateRegistry({
      registry: { ...registry, defaultStrategy: 'rolling' },
      rootDir: ROOT,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('defaultStrategy');
  });

  it('fails closed on an unknown strategy', () => {
    const result = evaluateRegistry({
      registry: {
        version: 1,
        defaultStrategy: 'canary',
        services: { 'project-one-api': { strategy: 'direct' } },
      },
      rootDir: ROOT,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('estrategia desconocida');
  });

  it('fails closed when an opt-in strategy has no ADR', () => {
    const result = evaluateRegistry({
      registry: {
        version: 1,
        defaultStrategy: 'canary',
        services: { 'project-one-api': { strategy: 'blue-green' } },
      },
      rootDir: ROOT,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('opt-in');
  });

  it('fails closed when the registered ADR does not exist', () => {
    const result = evaluateRegistry({
      registry: {
        version: 1,
        defaultStrategy: 'canary',
        services: {
          'project-one-api': {
            strategy: 'blue-green',
            adr: 'docs/adr/missing.md',
          },
        },
      },
      rootDir: tempRoot({}),
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('no existe');
  });

  it('fails closed when the ADR does not mention the service or strategy', () => {
    const root = tempRoot({
      'docs/adr/blue.md': '# ADR\nblue-green para otro-servicio\n',
    });
    const result = evaluateRegistry({
      registry: {
        version: 1,
        defaultStrategy: 'canary',
        services: {
          'project-one-api': {
            strategy: 'blue-green',
            adr: 'docs/adr/blue.md',
          },
        },
      },
      rootDir: root,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('no menciona el servicio');
  });

  it('accepts blue-green opt-in with an existing ADR for the service', () => {
    const root = tempRoot({
      'docs/adr/project-one-api-blue-green.md':
        '# ADR: project-one-api usa blue-green\n',
    });
    const result = evaluateRegistry({
      registry: {
        version: 1,
        defaultStrategy: 'canary',
        services: {
          'project-one-api': {
            strategy: 'blue-green',
            adr: 'docs/adr/project-one-api-blue-green.md',
          },
        },
      },
      rootDir: root,
    });
    expect(result.status).toBe('PASS');
    expect(result.services).toEqual([
      {
        service: 'project-one-api',
        strategy: 'blue-green',
        adr: 'docs/adr/project-one-api-blue-green.md',
        source: 'registered',
      },
    ]);
  });

  it('fails closed when the registry is missing or invalid', () => {
    expect(evaluateRegistry({ registry: null, rootDir: ROOT }).status).toBe(
      'FAIL'
    );
    expect(
      evaluateRegistry({ registry: { version: 2 }, rootDir: ROOT }).status
    ).toBe('FAIL');
  });
});

describe('Rollout CRD canary por defecto (tasks 1.1, 1.3)', () => {
  it('passes with the versioned Rollout CRD and canary default', () => {
    const result = evaluateRollouts({
      docs: loadManifestDocs(),
      registry,
      rootDir: ROOT,
    });
    expect(result.status).toBe('PASS');
    expect(result.rollouts).toHaveLength(1);
    expect(result.rollouts[0]).toMatchObject({
      name: 'project-one-api',
      registeredStrategy: 'canary',
      manifestStrategy: 'canary',
      ok: true,
    });
  });

  it('uses canary for a service without a registry entry', () => {
    const docs = loadManifestDocs();
    docs.find((doc) => doc.kind === 'Rollout').metadata.name = 'new-service';
    const result = evaluateRollouts({
      docs,
      registry: { version: 1, defaultStrategy: 'canary', services: {} },
      rootDir: ROOT,
    });
    expect(result.status).toBe('PASS');
    expect(result.rollouts[0].registeredStrategy).toBe('canary');
  });

  it('fails closed when a manifest uses blue-green without registration', () => {
    const docs = loadManifestDocs();
    const rollout = docs.find((doc) => doc.kind === 'Rollout');
    rollout.spec.strategy = { blueGreen: { activeService: 'api' } };
    const result = evaluateRollouts({ docs, registry, rootDir: ROOT });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('manifest usa blue-green');
  });

  it('accepts blue-green when registered per service with an ADR', () => {
    const root = tempRoot({
      'docs/adr/blue-green.md': 'project-one-api blue-green ADR\n',
    });
    const docs = loadManifestDocs();
    const rollout = docs.find((doc) => doc.kind === 'Rollout');
    rollout.spec.strategy = { blueGreen: { activeService: 'project-one-api' } };
    const result = evaluateRollouts({
      docs,
      registry: {
        version: 1,
        defaultStrategy: 'canary',
        services: {
          'project-one-api': {
            strategy: 'blue-green',
            adr: 'docs/adr/blue-green.md',
          },
        },
      },
      rootDir: root,
    });
    expect(result.status).toBe('PASS');
    expect(result.rollouts[0].manifestStrategy).toBe('blue-green');
  });

  it('fails closed when a service registered rolling still uses a Rollout CRD', () => {
    const root = tempRoot({
      'docs/adr/rolling.md': 'project-one-api rolling ADR\n',
    });
    const result = evaluateRollouts({
      docs: loadManifestDocs(),
      registry: {
        version: 1,
        defaultStrategy: 'canary',
        services: {
          'project-one-api': {
            strategy: 'rolling',
            adr: 'docs/adr/rolling.md',
          },
        },
      },
      rootDir: root,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('registrado como rolling');
  });

  it('accepts rolling registration when other services stay on canary', () => {
    const root = tempRoot({
      'docs/adr/rolling.md': 'project-one-api rolling ADR\n',
    });
    const docs = loadManifestDocs();
    docs.find((doc) => doc.kind === 'Rollout').metadata.name = 'other-api';
    const result = evaluateRollouts({
      docs,
      registry: {
        version: 1,
        defaultStrategy: 'canary',
        services: {
          'project-one-api': {
            strategy: 'rolling',
            adr: 'docs/adr/rolling.md',
          },
        },
      },
      rootDir: root,
    });
    expect(result.status).toBe('PASS');
    expect(result.services[0]).toMatchObject({
      service: 'project-one-api',
      strategy: 'rolling',
    });
  });

  it('fails closed when there is no Rollout CRD', () => {
    const result = evaluateRollouts({
      docs: [],
      registry,
      rootDir: ROOT,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('sin Rollout CRD');
  });

  it('fails closed on invalid apiVersion or ambiguous strategy', () => {
    const docs = loadManifestDocs();
    const rollout = docs.find((doc) => doc.kind === 'Rollout');
    rollout.apiVersion = 'apps/v1';
    const badApi = evaluateRollouts({ docs, registry, rootDir: ROOT });
    expect(badApi.status).toBe('FAIL');
    expect(badApi.errors.join(' ')).toContain('apiVersion invalida');
    rollout.apiVersion = 'argoproj.io/v1alpha1';
    rollout.spec.strategy.blueGreen = { activeService: 'api' };
    const both = evaluateRollouts({ docs, registry, rootDir: ROOT });
    expect(both.status).toBe('FAIL');
    expect(both.errors.join(' ')).toContain('a la vez');
  });

  it('fails closed when a Rollout has no strategy', () => {
    const docs = loadManifestDocs();
    delete docs.find((doc) => doc.kind === 'Rollout').spec.strategy;
    const result = evaluateRollouts({ docs, registry, rootDir: ROOT });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('spec.strategy ausente');
  });
});

describe('router de trafico como prerrequisito (design D4/D5)', () => {
  it('runs best-effort by replica when the router is absent (documented)', () => {
    const result = evaluateRouter({ router: null });
    expect(result.status).toBe('BEST-EFFORT');
    expect(result.trafficWeights).toBe('replica-best-effort');
    expect(result.errors).toEqual([]);
    expect(result.warnings.join(' ')).toContain('best-effort');
  });

  it('accepts a ready ALB or Gateway API router', () => {
    const alb = evaluateRouter({ router: { provider: 'alb', ready: true } });
    expect(alb.status).toBe('READY');
    expect(alb.trafficWeights).toBe('weighted');
    const gateway = evaluateRouter({
      router: { provider: 'gateway-api', ready: true },
    });
    expect(gateway.status).toBe('READY');
  });

  it('fails closed when the router is not ready or has an invalid provider', () => {
    const notReady = evaluateRouter({
      router: { provider: 'alb', ready: false },
    });
    expect(notReady.status).toBe('NOT-READY');
    expect(notReady.errors.join(' ')).toContain('no listo');
    const badProvider = evaluateRouter({
      router: { provider: 'nginx', ready: true },
    });
    expect(badProvider.status).toBe('NOT-READY');
    expect(badProvider.errors.join(' ')).toContain('proveedor invalido');
    const invalid = evaluateRouter({ router: 'alb' });
    expect(invalid.status).toBe('NOT-READY');
  });
});

describe('gate + CLI', () => {
  it('builds the PASS report with best-effort router by default', () => {
    const report = evaluateGate({
      docs: loadManifestDocs(),
      manifestPaths: [DEFAULT_MANIFEST_DIR],
      registry,
      registryPath: DEFAULT_REGISTRY_PATH,
      rootDir: ROOT,
      now: new Date('2026-12-19T00:00:00Z'),
    });
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.generatedAt).toBe('2026-12-19T00:00:00.000Z');
    expect(report.strategy.defaultStrategy).toBe('canary');
    expect(report.strategy.services[0].strategy).toBe('canary');
    expect(report.router.status).toBe('BEST-EFFORT');
    expect(report.warnings.join(' ')).toContain('best-effort');
  });

  it('fails closed when the router is present but not ready', () => {
    const report = evaluateGate({
      docs: loadManifestDocs(),
      registry,
      rootDir: ROOT,
      router: { provider: 'alb', ready: false },
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.errors.join(' ')).toContain('router');
  });

  it('CLI PASS exits 0 and writes the report', () => {
    const dir = tempRoot({});
    const out = path.join(dir, 'report.json');
    const result = runCli(['--out', out]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.router.status).toBe('BEST-EFFORT');
    expect(report.manifests.files).toEqual([DEFAULT_MANIFEST_DIR]);
  });

  it('CLI accepts an inline router status and reports weighted routing', () => {
    const dir = tempRoot({});
    const out = path.join(dir, 'report.json');
    const result = runCli([
      '--router-status',
      '{"provider":"alb","ready":true}',
      '--out',
      out,
    ]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.router.status).toBe('READY');
    expect(report.router.trafficWeights).toBe('weighted');
  });

  it('CLI reads router status from STAGE10_ROUTER_STATUS', () => {
    const dir = tempRoot({});
    const out = path.join(dir, 'report.json');
    const result = runCli(['--out', out], {
      STAGE10_ROUTER_STATUS: '{"provider":"gateway-api","ready":true}',
    });
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.router.provider).toBe('gateway-api');
  });

  it('CLI fails (exit 1) when the router is not ready', () => {
    const dir = tempRoot({});
    const out = path.join(dir, 'report.json');
    const result = runCli([
      '--router-status',
      '{"provider":"alb","ready":false}',
      '--out',
      out,
    ]);
    expect(result.code).toBe(1);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('FAIL');
  });

  it('CLI fails (exit 1) when the manifests or registry are missing', () => {
    const dir = tempRoot({});
    const missingManifests = runCli([
      '--manifests',
      path.join(dir, 'does-not-exist'),
      '--out',
      path.join(dir, 'report.json'),
    ]);
    expect(missingManifests.code).toBe(1);
    const missingRegistry = runCli([
      '--registry',
      path.join(dir, 'missing.json'),
      '--out',
      path.join(dir, 'report2.json'),
    ]);
    expect(missingRegistry.code).toBe(1);
  });

  it('wires the Stage 10 job in deploy.yml with needs and if: success()', () => {
    const job = deploy.jobs['cd-stage10-canary-strategy'];
    expect(job).toBeTruthy();
    expect(job.needs).toEqual(['cd-stage10-db-expand']);
    expect(job.if).toBe('success()');
    expect(deploy.jobs['cd-stage10-db-expand']).toBeTruthy();
    const scriptStep = job.steps.find(
      (step) =>
        typeof step.run === 'string' &&
        step.run.includes('scripts/ci/stage10-canary-strategy.mjs')
    );
    expect(scriptStep).toBeTruthy();
    expect(scriptStep.run).toContain('deploy/argo-rollouts');
    expect(scriptStep.run).toContain('deploy/strategies/registry.json');
    const upload = job.steps.find((step) =>
      String(step.uses ?? '').startsWith('actions/upload-artifact@')
    );
    expect(upload?.with?.name).toBe(
      'evidence-stage10-canary-strategy-${{ github.run_id }}'
    );
  });
});
