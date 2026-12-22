import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import { normalizeHistory } from './dora-metrics-export.mjs';
import {
  CONTRACT_VERSION,
  EVENTS_KIND,
  EVENT_TYPES,
  REPORT_KIND,
  emitEvents,
  evaluateCapture,
  extractRecord,
} from './stage10-dora-capture.mjs';

const CLI = fileURLToPath(
  new URL('./stage10-dora-capture.mjs', import.meta.url)
);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const deploy = parse(
  fs.readFileSync(path.join(ROOT, '.github/workflows/deploy.yml'), 'utf8')
);
const NOW = new Date('2026-12-19T12:00:00Z');
const DIGEST = `sha256:${'a'.repeat(64)}`;

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempDir(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dora-capture-'));
  createdDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(
      path.join(dir, name),
      typeof content === 'string' ? content : JSON.stringify(content, null, 2)
    );
  }
  return dir;
}

function validRecord(overrides = {}) {
  return {
    startedAt: '2026-12-19T11:00:00.000Z',
    finishedAt: '2026-12-19T11:30:00.000Z',
    commitSha: 'abc123def456',
    previousDeploySha: 'feedbeef1234',
    digest: DIGEST,
    actor: 'octocat',
    strategy: 'canary',
    stage9RecordRef: 'evidence-stage9-acceptance-verification-1',
    canaryAnalysisRun: 'evidence-stage10-canary-analysis-rollback-1',
    iacPlanRef: 'N/A',
    migrationExpandRef: 'evidence-stage10-db-expand-1',
    smokeResult: 'PASS',
    finalResult: 'success',
    mark: 'none',
    changeId: 'PR#42',
    ...overrides,
  };
}

function reportWith(recordOverrides = {}, reportOverrides = {}) {
  return {
    kind: 'stage10-deployment-event-record',
    environment: 'production',
    deployments: { created: { deploymentId: 101 } },
    record: validRecord(recordOverrides),
    ...reportOverrides,
  };
}

function runCli(args, env = {}) {
  try {
    const stdout = execFileSync(process.execPath, [CLI, ...args], {
      cwd: ROOT,
      stdio: 'pipe',
      env: {
        ...process.env,
        STAGE10_DORA_RECORD: '',
        STAGE10_ENVIRONMENT: '',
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

describe('contrato de eventos (task 1.3)', () => {
  it('exports a versioned event contract with the four event types', () => {
    expect(CONTRACT_VERSION).toBe('1.0');
    expect(EVENT_TYPES).toEqual([
      'dora.deploy.frequency',
      'dora.deploy.lead_time',
      'dora.deploy.failed_change',
      'dora.deploy.rework',
    ]);
  });

  it('extracts the record from the deployment event record report', () => {
    const extracted = extractRecord(reportWith());
    expect(extracted.commitSha).toBe('abc123def456');
    expect(extracted.environment).toBe('production');
    expect(extracted.deploymentId).toBe(101);
  });

  it('accepts a plain record object', () => {
    expect(extractRecord(validRecord()).commitSha).toBe('abc123def456');
  });
});

describe('emision de eventos (task 1.2, D1, D2)', () => {
  it('emits frequency and lead_time for a successful deploy', () => {
    const result = emitEvents({
      record: reportWith({}, { deployments: { created: { deploymentId: 7 } } }),
      now: NOW,
    });
    expect(result.errors).toEqual([]);
    expect(result.events.map((event) => event.type)).toEqual([
      'dora.deploy.frequency',
      'dora.deploy.lead_time',
    ]);
    const frequency = result.events[0];
    expect(frequency).toMatchObject({
      contractVersion: '1.0',
      source: 'stage10-deployment-event-record',
      type: 'dora.deploy.frequency',
      deploymentId: '7',
      environment: 'production',
      changeId: 'PR#42',
      sha: 'abc123def456',
      previousSha: 'feedbeef1234',
      deployedAt: '2026-12-19T11:30:00.000Z',
      finalResult: 'success',
      mark: 'none',
      strategy: 'canary',
      digest: DIGEST,
    });
  });

  it('emits lead_time with the previous SHA and raw timestamps (no calculation)', () => {
    const result = emitEvents({
      record: reportWith({ commitAt: '2026-12-18T09:00:00.000Z' }),
      now: NOW,
    });
    const lead = result.events.find((e) => e.type === 'dora.deploy.lead_time');
    expect(lead.commitAt).toBe('2026-12-18T09:00:00.000Z');
    expect(lead.previousSha).toBe('feedbeef1234');
    expect(lead.deployedAt).toBe('2026-12-19T11:30:00.000Z');
    expect(lead).not.toHaveProperty('leadTimeHours');
  });

  it('warns but still emits lead_time when commitAt is missing', () => {
    const result = emitEvents({ record: reportWith(), now: NOW });
    expect(result.events.map((e) => e.type)).toContain('dora.deploy.lead_time');
    expect(result.warnings.join(' ')).toContain('commitAt');
    expect(result.events[1].commitAt).toBeNull();
  });

  it('emits failed_change for a failed deploy', () => {
    const result = emitEvents({
      record: reportWith({ finalResult: 'failure', smokeResult: 'FAIL' }),
      now: NOW,
    });
    const failed = result.events.find(
      (e) => e.type === 'dora.deploy.failed_change'
    );
    expect(failed).toBeTruthy();
    expect(failed.smokeResult).toBe('FAIL');
    expect(result.events.some((e) => e.type === 'dora.deploy.rework')).toBe(
      false
    );
  });

  it('emits failed_change and rework for a rollback mark', () => {
    const result = emitEvents({
      record: reportWith({ mark: 'rollback' }),
      now: NOW,
    });
    const types = result.events.map((e) => e.type);
    expect(types).toContain('dora.deploy.failed_change');
    expect(types).toContain('dora.deploy.rework');
    const rework = result.events.find((e) => e.type === 'dora.deploy.rework');
    expect(rework.mark).toBe('rollback');
    expect(rework.reworkOf).toBe('feedbeef1234');
  });

  it('emits rework (and not failed_change) for a hotfix mark', () => {
    const result = emitEvents({
      record: reportWith({ mark: 'hotfix' }),
      now: NOW,
    });
    const types = result.events.map((e) => e.type);
    expect(types).toContain('dora.deploy.rework');
    expect(types).not.toContain('dora.deploy.failed_change');
  });

  it('emits failed_change (not rework) for a roll-forward mark', () => {
    const result = emitEvents({
      record: reportWith({ mark: 'roll-forward' }),
      now: NOW,
    });
    const types = result.events.map((e) => e.type);
    expect(types).toContain('dora.deploy.failed_change');
    expect(types).not.toContain('dora.deploy.rework');
  });

  it('reports an error (advisory) when the record is missing or invalid', () => {
    expect(emitEvents({ record: null }).errors.length).toBeGreaterThan(0);
    const invalid = emitEvents({
      record: validRecord({ commitSha: '', finalResult: 'bogus' }),
    });
    expect(invalid.events).toEqual([]);
    expect(invalid.errors.length).toBeGreaterThan(0);
  });

  it('builds a deployHistoryEntry compatible with Stage 11 normalizeHistory', () => {
    const result = emitEvents({
      record: reportWith({ mark: 'rollback' }),
      now: NOW,
    });
    const [entry] = normalizeHistory({
      deployments: [result.deployHistoryEntry],
    });
    expect(entry.environment).toBe('production');
    expect(entry.status).toBe('success');
    expect(entry.rework).toBe(true);
    expect(entry.deployedAt).toBe('2026-12-19T11:30:00.000Z');
    expect(entry.recoveredAt).toBe('2026-12-19T11:30:00.000Z');
  });

  it('marks a failed deploy as failed in the deployHistoryEntry', () => {
    const result = emitEvents({
      record: reportWith({ finalResult: 'failure' }),
      now: NOW,
    });
    expect(result.deployHistoryEntry.status).toBe('failed');
    expect(result.deployHistoryEntry.rework).toBe(false);
  });
});

describe('evaluateCapture (task 1.1, 2.1, D4)', () => {
  it('smoke: emits events with the correct fields', () => {
    const report = evaluateCapture({
      record: reportWith({ commitAt: '2026-12-18T09:00:00.000Z' }),
      now: NOW,
    });
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.advisory).toBe(true);
    expect(report.verdict).toBe('PASS');
    expect(report.contractVersion).toBe(CONTRACT_VERSION);
    expect(report.eventCount).toBe(2);
    expect(report.events[0].type).toBe('dora.deploy.frequency');
    expect(report.events[1].type).toBe('dora.deploy.lead_time');
    expect(report.deployHistoryEntry.firstCommitAt).toBe(
      '2026-12-18T09:00:00.000Z'
    );
  });

  it('returns ADVISORY (not FAIL) when emission fails (advisory, no bloquea)', () => {
    const report = evaluateCapture({
      record: null,
      inputErrors: ['record no encontrado'],
      now: NOW,
    });
    expect(report.verdict).toBe('ADVISORY');
    expect(report.advisory).toBe(true);
    expect(report.errors.length).toBeGreaterThan(0);
    expect(report.warnings.join(' ')).toContain('advisory');
  });

  it('uses the explicit deployment id and environment', () => {
    const report = evaluateCapture({
      record: validRecord(),
      deploymentId: 99,
      environment: 'production',
      now: NOW,
    });
    expect(report.events[0].deploymentId).toBe('99');
    expect(report.deployHistoryEntry.id).toBe('99');
  });
});

describe('CLI (task 1.1, 2.1)', () => {
  it('exits 0 and writes capture and events files for a valid record', () => {
    const dir = tempDir({
      'deployment-event-record.json': reportWith({
        commitAt: '2026-12-18T09:00:00.000Z',
      }),
    });
    const out = path.join(dir, 'dora-capture.json');
    const eventsOut = path.join(dir, 'dora-events.json');
    const result = runCli([
      '--record',
      path.join(dir, 'deployment-event-record.json'),
      '--now',
      NOW.toISOString(),
      '--out',
      out,
      '--events-out',
      eventsOut,
    ]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.events).toHaveLength(2);
    const eventsFile = JSON.parse(fs.readFileSync(eventsOut, 'utf8'));
    expect(eventsFile.kind).toBe(EVENTS_KIND);
    expect(eventsFile.contractVersion).toBe(CONTRACT_VERSION);
    expect(eventsFile.events).toHaveLength(2);
    expect(eventsFile.deployHistoryEntry.sha).toBe('abc123def456');
  });

  it('exits 0 with ADVISORY when the record file is missing (no bloquea)', () => {
    const dir = tempDir();
    const out = path.join(dir, 'dora-capture.json');
    const result = runCli([
      '--record',
      path.join(dir, 'missing.json'),
      '--out',
      out,
    ]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('ADVISORY');
    expect(report.events).toEqual([]);
  });

  it('exits 0 with ADVISORY when the record JSON is invalid', () => {
    const dir = tempDir({ 'bad.json': '{not json' });
    const out = path.join(dir, 'dora-capture.json');
    const result = runCli([
      '--record',
      path.join(dir, 'bad.json'),
      '--out',
      out,
    ]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('ADVISORY');
  });

  it('reads the record path from STAGE10_DORA_RECORD', () => {
    const dir = tempDir({ 'record.json': reportWith({ mark: 'hotfix' }) });
    const out = path.join(dir, 'dora-capture.json');
    const result = runCli(['--out', out, '--now', NOW.toISOString()], {
      STAGE10_DORA_RECORD: path.join(dir, 'record.json'),
    });
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.events.map((e) => e.type)).toEqual([
      'dora.deploy.frequency',
      'dora.deploy.lead_time',
      'dora.deploy.rework',
    ]);
  });
});

describe('wiring en deploy.yml (task 1.1, 1.4)', () => {
  it('defines the separate job with if: always() and needs the event record', () => {
    const job = deploy.jobs['cd-stage10-dora-capture'];
    expect(job).toBeTruthy();
    expect(job.if).toBe('always()');
    expect(job.needs).toEqual(['cd-stage10-deployment-event-record']);
    const scriptStep = job.steps.find(
      (step) =>
        typeof step.run === 'string' &&
        step.run.includes('scripts/ci/stage10-dora-capture.mjs')
    );
    expect(scriptStep).toBeTruthy();
    expect(scriptStep['continue-on-error']).toBe(true);
    const download = job.steps.find((step) =>
      String(step.uses ?? '').startsWith('actions/download-artifact@')
    );
    expect(download?.with?.name).toBe(
      'evidence-stage10-deployment-event-record-${{ github.run_id }}'
    );
    const upload = job.steps.find((step) =>
      String(step.uses ?? '').startsWith('actions/upload-artifact@')
    );
    expect(upload?.with?.name).toBe(
      'evidence-stage10-dora-capture-${{ github.run_id }}'
    );
    expect(upload?.with?.['retention-days']).toBe(90);
  });

  it('is a member of stage10-deploy-governance', () => {
    expect(deploy.jobs['stage10-deploy-governance'].needs).toContain(
      'cd-stage10-dora-capture'
    );
  });

  it('does not run inside the deployment event record job (separate job, D3)', () => {
    const recordJob = deploy.jobs['cd-stage10-deployment-event-record'];
    const usesCapture = recordJob.steps.some(
      (step) =>
        typeof step.run === 'string' &&
        step.run.includes('stage10-dora-capture')
    );
    expect(usesCapture).toBe(false);
  });
});
