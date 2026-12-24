import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  WAF_ANNOTATION,
  evaluateWafIngressManifests,
  evaluateWafIngressPolicy,
  extractIngresses,
} from './policy-waf-ingress.mjs';

const CLI = fileURLToPath(new URL('./policy-waf-ingress.mjs', import.meta.url));
const deploy = parse(
  readFileSync(
    new URL('../../.github/workflows/deploy.yml', import.meta.url),
    'utf8'
  )
);
const rego = readFileSync(
  new URL('../../policies/waf-ingress.rego', import.meta.url),
  'utf8'
);

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const ARN =
  'arn:aws:wafv2:us-east-1:123456789012:global/webacl/project-one-waf/abcd-1234';

function albIngress({
  annotations = {},
  name = 'api',
  namespace = 'staging',
} = {}) {
  return {
    kind: 'Ingress',
    apiVersion: 'networking.k8s.io/v1',
    metadata: { name, namespace, annotations },
    spec: { ingressClassName: 'alb' },
  };
}

function writeManifest(content, filename = 'ingress.yaml') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'waf-ingress-'));
  createdDirs.push(dir);
  const file = path.join(dir, filename);
  fs.writeFileSync(file, content);
  return { dir, file };
}

function runCli(args) {
  try {
    const stdout = execFileSync(process.execPath, [CLI, ...args], {
      stdio: 'pipe',
    });
    return { code: 0, output: stdout.toString() };
  } catch (error) {
    return {
      code: error.status,
      output: `${error.stdout?.toString() ?? ''}${error.stderr?.toString() ?? ''}`,
    };
  }
}

describe('extractIngresses + evaluateWafIngressPolicy', () => {
  it('extracts class alb Ingress via spec.ingressClassName and legacy annotation', () => {
    const ingresses = extractIngresses(
      [
        albIngress(),
        {
          kind: 'Ingress',
          apiVersion: 'networking.k8s.io/v1',
          metadata: {
            name: 'legacy',
            annotations: { 'kubernetes.io/ingress.class': 'alb' },
          },
          spec: {},
        },
      ],
      'ingress.yaml'
    );
    expect(ingresses).toHaveLength(2);
    expect(ingresses[0].ingressClassName).toBe('alb');
    expect(ingresses[1].ingressClassName).toBe('alb');
  });

  it('fails closed for class alb Ingress without the wafv2-acl-arn annotation', () => {
    const ingresses = extractIngresses([albIngress()], 'ingress.yaml');
    const result = evaluateWafIngressPolicy({ ingresses });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain(WAF_ANNOTATION);
    expect(result.checkedIngresses).toBe(1);
    expect(result.ingresses[0].ok).toBe(false);
  });

  it('fails closed for an empty wafv2-acl-arn annotation', () => {
    const ingresses = extractIngresses(
      [albIngress({ annotations: { [WAF_ANNOTATION]: '  ' } })],
      'ingress.yaml'
    );
    const result = evaluateWafIngressPolicy({ ingresses });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('fail-closed');
  });

  it('passes when the class alb Ingress declares the wafv2-acl-arn annotation', () => {
    const ingresses = extractIngresses(
      [albIngress({ annotations: { [WAF_ANNOTATION]: ARN } })],
      'ingress.yaml'
    );
    const result = evaluateWafIngressPolicy({ ingresses });
    expect(result.verdict).toBe('PASS');
    expect(result.errors).toEqual([]);
    expect(result.checkedIngresses).toBe(1);
    expect(result.ingresses[0]).toMatchObject({
      applicable: true,
      ok: true,
      wafAclArn: ARN,
    });
  });

  it('ignores non-alb Ingress and non-Ingress resources', () => {
    const ingresses = extractIngresses(
      [
        {
          kind: 'Ingress',
          metadata: { name: 'nginx-app' },
          spec: { ingressClassName: 'nginx' },
        },
        { kind: 'Service', metadata: { name: 'api' } },
      ],
      'other.yaml'
    );
    const result = evaluateWafIngressPolicy({ ingresses });
    expect(result.verdict).toBe('PASS');
    expect(result.checkedIngresses).toBe(0);
    expect(result.ignoredIngresses).toBe(1);
  });

  it('handles kind: List items', () => {
    const docs = [
      {
        kind: 'List',
        items: [
          albIngress({ name: 'missing-waf' }),
          albIngress({
            name: 'with-waf',
            annotations: { [WAF_ANNOTATION]: ARN },
          }),
        ],
      },
    ];
    const result = evaluateWafIngressPolicy({
      ingresses: extractIngresses(docs, 'list.yaml'),
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('missing-waf');
  });
});

describe('evaluateWafIngressManifests + CLI', () => {
  it('fails when an Ingress without annotation is in the rendered manifest', () => {
    const manifest = writeManifest(
      `apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: api-public
  namespace: staging
spec:
  ingressClassName: alb
  rules: []
`
    );
    const report = evaluateWafIngressManifests({
      inputPaths: [manifest.dir],
      now: new Date('2026-12-18T10:00:00.000Z'),
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.kind).toBe('stage9-policy-waf-ingress');
    expect(report.checkedIngresses).toBe(1);
    expect(report.errors.join(' ')).toContain('api-public');

    const outPath = path.join(manifest.dir, 'report.json');
    const cli = runCli(['--input', manifest.dir, '--out', outPath]);
    expect(cli.code).toBe(1);
    const written = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    expect(written.verdict).toBe('FAIL');
  });

  it('passes multi-document YAML when all alb Ingress declare the annotation', () => {
    const manifest = writeManifest(
      `apiVersion: v1
kind: ConfigMap
metadata:
  name: app-config
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: api-public
  namespace: staging
  annotations:
    alb.ingress.kubernetes.io/wafv2-acl-arn: ${ARN}
spec:
  ingressClassName: alb
`
    );
    const report = evaluateWafIngressManifests({
      inputPaths: [manifest.dir],
    });
    expect(report.verdict).toBe('PASS');
    expect(report.errors).toEqual([]);
    expect(report.checkedIngresses).toBe(1);

    const outPath = path.join(manifest.dir, 'report.json');
    const cli = runCli(['--input', manifest.dir, '--out', outPath]);
    expect(cli.code).toBe(0);
    expect(JSON.parse(fs.readFileSync(outPath, 'utf8')).verdict).toBe('PASS');
  });

  it('fails closed on invalid manifest, missing input or no input', () => {
    const manifest = writeManifest('kind: [broken\n', 'bad.yaml');
    const invalid = evaluateWafIngressManifests({
      inputPaths: [manifest.dir],
    });
    expect(invalid.verdict).toBe('FAIL');
    expect(invalid.errors.join(' ')).toContain('manifest inválido');

    const missing = evaluateWafIngressManifests({
      inputPaths: [path.join(manifest.dir, 'absent')],
    });
    expect(missing.verdict).toBe('FAIL');
    expect(missing.errors.join(' ')).toContain('input inexistente');

    const none = evaluateWafIngressManifests({ inputPaths: [] });
    expect(none.verdict).toBe('FAIL');
    expect(none.errors.join(' ')).toContain('sin --input');
  });

  it('has the Rego policy-as-code with the wafv2-acl-arn rule', () => {
    expect(rego).toContain('package main');
    expect(rego).toContain('alb.ingress.kubernetes.io/wafv2-acl-arn');
    expect(rego).toContain('deny[msg]');
    expect(rego).toContain('ingress_class == "alb"');
  });
});

describe('policy WAF ingress workflow wiring', () => {
  const job = deploy.jobs['cd-stage9-policy-waf-ingress'];

  it('defines the Stage 9 policy job with fail-closed script and report artifact', () => {
    expect(job).toBeTruthy();
    expect(job.if).toBe('always()');
    expect(job['timeout-minutes']).toBeLessThanOrEqual(10);
    const text = JSON.stringify(job);
    expect(text).toContain('scripts/ci/policy-waf-ingress.mjs');
    expect(text).toContain('--input');
    expect(text).toContain('--out');
    expect(text).toContain('STAGE9_INGRESS_MANIFEST_PATH');
    const upload = job.steps.find((step) =>
      String(step.with?.name ?? '').includes(
        'evidence-stage9-policy-waf-ingress-'
      )
    );
    expect(upload).toBeTruthy();
    expect(upload.if).toBe('always()');
    expect(upload.with['retention-days']).toBe(90);
    expect(String(upload.uses)).toMatch(/@[0-9a-f]{40}/);
  });

  it('registers the policy job in the stage9-security aggregator', () => {
    expect(deploy.jobs['stage9-security'].needs).toEqual([
      'cd-stage9-policy-waf-ingress',
      'cd-stage9-security-gate',
      'cd-stage9-pentest-verification',
    ]);
    expect(deploy.jobs['stage9-complete'].needs).toContain('stage9-security');
  });
});
