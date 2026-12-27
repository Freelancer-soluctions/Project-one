import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_CRITICAL,
  DEFAULT_MAX_HIGH,
  REPORT_KIND,
  evaluateDastReport,
  evaluateProwlerCsv,
  evaluateSecurityGate,
  parseCsv,
} from './stage9-security-gate.mjs';

const CLI = fileURLToPath(
  new URL('./stage9-security-gate.mjs', import.meta.url)
);
const deploy = parse(
  readFileSync(
    new URL('../../.github/workflows/deploy.yml', import.meta.url),
    'utf8'
  )
);

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function zapReport(alerts = []) {
  return JSON.stringify({
    site: [{ '@name': 'https://staging.example', alerts }],
  });
}

function prowlerCsv(rows = []) {
  const header = 'CHECK_ID,STATUS,SEVERITY,RESOURCE_UID';
  return [header, ...rows].join('\n');
}

function makeEvidence({ dast = zapReport(), prowler = prowlerCsv() } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stage9-sec-'));
  createdDirs.push(root);
  const dastDir = path.join(root, 'dast');
  const prowlerDir = path.join(root, 'prowler');
  if (dast !== null) {
    fs.mkdirSync(dastDir, { recursive: true });
    fs.writeFileSync(path.join(dastDir, 'zap-af-report.json'), dast);
  }
  if (prowler !== null) {
    fs.mkdirSync(prowlerDir, { recursive: true });
    fs.writeFileSync(path.join(prowlerDir, 'prowler-output.csv'), prowler);
  }
  return { root, dastDir, prowlerDir };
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

describe('evaluateDastReport', () => {
  it('counts ZAP alerts by severity and flags critical/high', () => {
    const result = evaluateDastReport(
      zapReport([
        { name: 'sql', riskcode: 3, riskdesc: 'High (High)', url: '/a' },
        { name: 'crit', riskcode: 4, riskdesc: 'Critical (High)', url: '/b' },
        { name: 'med', riskcode: 2, riskdesc: 'Medium (Medium)' },
      ])
    );
    expect(result.ok).toBe(true);
    expect(result.counts).toMatchObject({
      critical: 1,
      high: 1,
      medium: 1,
      low: 0,
    });
    expect(result.findings).toHaveLength(2);
  });

  it('fails closed on invalid or empty JSON', () => {
    expect(evaluateDastReport('').ok).toBe(false);
    expect(evaluateDastReport('{invalid').ok).toBe(false);
  });
});

describe('evaluateProwlerCsv', () => {
  it('counts only FAIL rows by SEVERITY and ignores PASS/INFO', () => {
    const result = evaluateProwlerCsv(
      prowlerCsv([
        's3_1,FAIL,Critical,arn:aws:s3:::a',
        's3_2,FAIL,High,arn:aws:s3:::b',
        's3_3,PASS,High,arn:aws:s3:::c',
        's3_4,FAIL,Medium,arn:aws:s3:::d',
        's3_5,FAIL,Informational,arn:aws:s3:::e',
      ])
    );
    expect(result.ok).toBe(true);
    expect(result.counts).toMatchObject({
      critical: 1,
      high: 1,
      medium: 1,
      info: 1,
    });
    expect(result.findings).toHaveLength(2);
  });

  it('parses quoted CSV fields and handles CRLF', () => {
    const rows = parseCsv('A,B\r\n"x, y","q ""z"""\r\n');
    expect(rows).toEqual([
      ['A', 'B'],
      ['x, y', 'q "z"'],
    ]);
  });

  it('fails closed when required columns are missing', () => {
    const result = evaluateProwlerCsv('CHECK_ID,RESOURCE_UID\ns3_1,arn\n');
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('SEVERITY');
  });
});

describe('evaluateSecurityGate', () => {
  it('passes when both artifacts are present with no findings above threshold', () => {
    const { dastDir, prowlerDir } = makeEvidence({
      dast: zapReport([{ riskcode: 2, name: 'medium-only' }]),
      prowler: prowlerCsv(['s3_1,FAIL,Medium,arn']),
    });
    const report = evaluateSecurityGate({
      dastDir,
      prowlerDir,
      now: new Date('2026-12-18T10:00:00.000Z'),
    });
    expect(report.verdict).toBe('PASS');
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.errors).toEqual([]);
    expect(report.thresholds).toEqual({
      maxCritical: DEFAULT_MAX_CRITICAL,
      maxHigh: DEFAULT_MAX_HIGH,
    });
  });

  it('fails closed when the DAST artifact is absent', () => {
    const { dastDir, prowlerDir } = makeEvidence({ dast: null });
    const report = evaluateSecurityGate({ dastDir, prowlerDir });
    expect(report.verdict).toBe('FAIL');
    expect(report.errors.join(' ')).toContain('DAST artifact ausente');
  });

  it('fails closed when the Prowler artifact is absent', () => {
    const { dastDir, prowlerDir } = makeEvidence({ prowler: null });
    const report = evaluateSecurityGate({ dastDir, prowlerDir });
    expect(report.verdict).toBe('FAIL');
    expect(report.errors.join(' ')).toContain('Prowler artifact ausente');
  });

  it('fails when DAST high exceeds default threshold and passes with configured threshold', () => {
    const { dastDir, prowlerDir } = makeEvidence({
      dast: zapReport([{ riskcode: 3, name: 'high-finding', url: '/x' }]),
    });
    const fail = evaluateSecurityGate({ dastDir, prowlerDir });
    expect(fail.verdict).toBe('FAIL');
    expect(fail.errors.join(' ')).toContain('DAST: 1 hallazgo(s) high');
    const pass = evaluateSecurityGate({
      dastDir,
      prowlerDir,
      maxHigh: 1,
    });
    expect(pass.verdict).toBe('PASS');
  });

  it('fails when Prowler critical/high exceeds threshold', () => {
    const { dastDir, prowlerDir } = makeEvidence({
      prowler: prowlerCsv([
        's3_1,FAIL,Critical,arn:aws:s3:::a',
        'iam_1,FAIL,High,arn:aws:iam::1',
      ]),
    });
    const report = evaluateSecurityGate({ dastDir, prowlerDir });
    expect(report.verdict).toBe('FAIL');
    expect(report.errors.join(' ')).toContain(
      'Prowler: 1 hallazgo(s) critical'
    );
    expect(report.errors.join(' ')).toContain('Prowler: 1 hallazgo(s) high');
    const pass = evaluateSecurityGate({
      dastDir,
      prowlerDir,
      maxCritical: 1,
      maxHigh: 1,
    });
    expect(pass.verdict).toBe('PASS');
  });

  it('fails closed on invalid thresholds', () => {
    const { dastDir, prowlerDir } = makeEvidence();
    expect(
      evaluateSecurityGate({ dastDir, prowlerDir, maxCritical: '-1' }).verdict
    ).toBe('FAIL');
    expect(
      evaluateSecurityGate({ dastDir, prowlerDir, maxHigh: 'abc' }).errors.join(
        ' '
      )
    ).toContain('threshold inválido');
  });
});

describe('CLI + workflow wiring', () => {
  it('writes the report and exits 0 on PASS / 1 on FAIL', () => {
    const passEvidence = makeEvidence({
      dast: zapReport(),
      prowler: prowlerCsv(),
    });
    const passOut = path.join(passEvidence.root, 'report.json');
    const pass = runCli([
      '--dast-dir',
      passEvidence.dastDir,
      '--prowler-dir',
      passEvidence.prowlerDir,
      '--out',
      passOut,
    ]);
    expect(pass.code).toBe(0);
    expect(JSON.parse(fs.readFileSync(passOut, 'utf8')).verdict).toBe('PASS');

    const failEvidence = makeEvidence({
      dast: zapReport([{ riskcode: 3, name: 'x' }]),
    });
    const failOut = path.join(failEvidence.root, 'report.json');
    const fail = runCli([
      '--dast-dir',
      failEvidence.dastDir,
      '--prowler-dir',
      failEvidence.prowlerDir,
      '--out',
      failOut,
    ]);
    expect(fail.code).toBe(1);
    expect(JSON.parse(fs.readFileSync(failOut, 'utf8')).verdict).toBe('FAIL');
  });

  const job = deploy.jobs['cd-stage9-security-gate'];

  it('defines the Stage 9 security gate job that downloads both Stage 7 artifacts', () => {
    expect(job).toBeTruthy();
    expect(job.if).toBe('always()');
    expect(job.needs).toEqual(['security-dast-active-scan']);
    const text = JSON.stringify(job);
    expect(text).toContain(
      'evidence-security-dast-active-scan-${{ github.run_id }}'
    );
    expect(text).toContain('evidence-security-cloud-posture-prowler-*');
    expect(text).toContain('scripts/ci/stage9-security-gate.mjs');
    expect(text).toContain('STAGE9_SECURITY_MAX_CRITICAL');
    expect(text).toContain('STAGE9_SECURITY_MAX_HIGH');
    expect(text).toContain('STAGE9_PROWLER_RUN_ID');
    const upload = job.steps.find((step) =>
      String(step.with?.name ?? '').includes('evidence-stage9-security-gate-')
    );
    expect(upload).toBeTruthy();
    expect(upload.if).toBe('always()');
    expect(upload.with['retention-days']).toBe(90);
    expect(String(upload.uses)).toMatch(/@[0-9a-f]{40}/);
  });

  it('registers the security gate in the stage9-security aggregator', () => {
    expect(deploy.jobs['stage9-security'].needs).toEqual([
      'cd-stage9-policy-waf-ingress',
      'cd-stage9-security-gate',
      'cd-stage9-pentest-verification',
    ]);
    expect(deploy.jobs['stage9-complete'].needs).toContain('stage9-security');
  });
});
