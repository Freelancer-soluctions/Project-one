import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  DATA_SUBJECT_DECISIONS,
  DEADLINE_KIND,
  DEFAULT_CONFIG_PATH,
  DEFAULT_JURISDICTION,
  REPORT_KIND,
  REPORT_ROUTES,
  addBusinessDays,
  addHours,
  computeDeadline,
  validateBreachRecord,
  validateConfig,
} from './breach-notification.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CLI = path.join(ROOT, 'scripts', 'ci', 'breach-notification.mjs');
const CONFIG_PATH = path.join(ROOT, DEFAULT_CONFIG_PATH);
const CONFIG = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
const SAMPLE_PATH = path.join(
  ROOT,
  'config',
  'breach-notification.sample-record.json'
);
const SAMPLE = JSON.parse(fs.readFileSync(SAMPLE_PATH, 'utf8'));
const NOW = new Date('2026-12-20T12:00:00Z');

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs)
    fs.rmSync(dir, { recursive: true, force: true });
});

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'breach-notification-'));
  createdDirs.push(dir);
  return dir;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function record(overrides = {}) {
  return { ...clone(SAMPLE), ...overrides };
}

describe('config and jurisdiction mapping (tasks 1.1, 1.4)', () => {
  it('declares Colombia as default with 15 business days and holidays', () => {
    expect(validateConfig(CONFIG)).toEqual([]);
    expect(CONFIG.defaultJurisdiction).toBe('CO');
    expect(CONFIG.deadlineBusinessDays).toBe(15);
    expect(CONFIG.jurisdictions.CO.deadlineBusinessDays).toBe(15);
    expect(CONFIG.jurisdictions.CO.mapping).toMatch(/15 dias habiles/);
    expect(Array.isArray(CONFIG.holidays.CO)).toBe(true);
    expect(CONFIG.holidays.CO.length).toBeGreaterThan(10);
    expect(CONFIG.notes).toMatch(/counsel/);
    expect(DEFAULT_JURISDICTION).toBe('CO');
  });

  it('maps non-Colombia jurisdictions to local DPA rules', () => {
    expect(CONFIG.jurisdictions.EU.deadlineHours).toBe(72);
    expect(CONFIG.jurisdictions.EU.mapping).toMatch(/GDPR/);
    expect(CONFIG.jurisdictions.US.mapping).toMatch(/estado por estado/);
  });

  it('rejects invalid config', () => {
    for (const [mutate, expected] of [
      [(c) => (c.defaultJurisdiction = ''), /defaultJurisdiction/],
      [(c) => (c.deadlineBusinessDays = 0), /deadlineBusinessDays/],
      [(c) => delete c.jurisdictions, /jurisdictions/],
      [(c) => delete c.jurisdictions.CO, /CO is required/],
      [(c) => (c.holidays = null), /holidays/],
      [(c) => (c.holidays.CO = ['2026/01/01']), /YYYY-MM-DD/],
    ]) {
      const bad = clone(CONFIG);
      mutate(bad);
      expect(validateConfig(bad).join(' ')).toMatch(expected);
    }
    expect(validateConfig(null).join(' ')).toMatch(/object/);
  });
});

describe('15-business-day deadline (task 1.1)', () => {
  it('adds business days skipping weekends and Colombian holidays', () => {
    const start = new Date('2026-01-05T10:00:00Z');
    const deadline = addBusinessDays(start, 15, CONFIG.holidays.CO);
    expect(deadline.toISOString()).toBe('2026-01-27T10:00:00.000Z');
    expect(
      addBusinessDays(
        new Date('2026-01-03T10:00:00Z'),
        15,
        CONFIG.holidays.CO
      ).toISOString()
    ).toBe('2026-01-26T10:00:00.000Z');
    expect(addBusinessDays(start, 0, []).toISOString()).toBe(
      start.toISOString()
    );
    expect(addBusinessDays('bad', 15, [])).toBeNull();
    expect(addBusinessDays(start, -1, [])).toBeNull();
  });

  it('starts the clock at detection + notice to the responsible team', () => {
    const sameTime = computeDeadline({
      detectedAt: '2026-01-06T10:00:00Z',
      notifiedResponsibleAt: '2026-01-06T10:00:00Z',
      config: CONFIG,
      now: new Date('2026-02-01T00:00:00Z'),
    });
    expect(sameTime.ok).toBe(true);
    expect(sameTime.clockStartAt).toBe('2026-01-06T10:00:00.000Z');

    const notifiedLater = computeDeadline({
      detectedAt: '2026-01-05T10:00:00Z',
      notifiedResponsibleAt: '2026-01-06T10:00:00Z',
      config: CONFIG,
      now: new Date('2026-02-01T00:00:00Z'),
    });
    expect(notifiedLater.clockStartAt).toBe('2026-01-06T10:00:00.000Z');
    expect(notifiedLater.deadlineAt).toBe('2026-01-28T10:00:00.000Z');
    expect(notifiedLater.deadlineBusinessDays).toBe(15);
  });

  it('counts skipped holidays and supports mapped jurisdictions', () => {
    const overHoliday = computeDeadline({
      detectedAt: SAMPLE.detectedAt,
      notifiedResponsibleAt: SAMPLE.notifiedResponsibleAt,
      jurisdiction: 'CO',
      config: CONFIG,
      now: NOW,
    });
    expect(overHoliday.ok).toBe(true);
    expect(overHoliday.deadlineAt).toBe('2026-12-23T11:00:00.000Z');
    expect(overHoliday.holidaysSkipped).toBe(1);

    const eu = computeDeadline({
      detectedAt: '2026-12-01T10:00:00Z',
      notifiedResponsibleAt: '2026-12-01T10:00:00Z',
      jurisdiction: 'EU',
      config: CONFIG,
      now: NOW,
    });
    expect(eu.ok).toBe(true);
    expect(eu.deadlineHours).toBe(72);
    expect(eu.deadlineAt).toBe('2026-12-04T10:00:00.000Z');

    const us = computeDeadline({
      detectedAt: '2026-12-01T10:00:00Z',
      notifiedResponsibleAt: '2026-12-01T10:00:00Z',
      jurisdiction: 'US',
      config: CONFIG,
      now: NOW,
    });
    expect(us.ok).toBe(true);
    expect(us.deadlineAt).toBeNull();
    expect(us.note).toMatch(/estado por estado/);

    const unknown = computeDeadline({
      detectedAt: '2026-12-01T10:00:00Z',
      notifiedResponsibleAt: '2026-12-01T10:00:00Z',
      jurisdiction: 'MX',
      config: CONFIG,
      now: NOW,
    });
    expect(unknown.ok).toBe(true);
    expect(unknown.mapped).toBe(false);
    expect(unknown.deadlineAt).toBeNull();
    expect(unknown.note).toMatch(/local DPA/);
  });

  it('rejects invalid dates, jurisdiction, config, and now', () => {
    expect(
      computeDeadline({
        detectedAt: 'bad',
        notifiedResponsibleAt: '2026-01-06T10:00:00Z',
        config: CONFIG,
        now: NOW,
      }).errors.join(' ')
    ).toMatch(/detectedAt/);
    expect(
      computeDeadline({
        detectedAt: '2026-01-06T10:00:00Z',
        notifiedResponsibleAt: 'bad',
        config: CONFIG,
        now: NOW,
      }).errors.join(' ')
    ).toMatch(/notifiedResponsibleAt/);
    expect(
      computeDeadline({
        detectedAt: '2026-01-06T10:00:00Z',
        notifiedResponsibleAt: '2026-01-05T10:00:00Z',
        config: CONFIG,
        now: NOW,
      }).errors.join(' ')
    ).toMatch(/before detectedAt/);
    expect(
      computeDeadline({
        detectedAt: '2027-01-06T10:00:00Z',
        notifiedResponsibleAt: '2027-01-06T10:00:00Z',
        config: CONFIG,
        now: NOW,
      }).errors.join(' ')
    ).toMatch(/future/);
    expect(
      computeDeadline({
        detectedAt: '2026-12-01T10:00:00Z',
        notifiedResponsibleAt: '2026-12-01T10:00:00Z',
        jurisdiction: '',
        config: CONFIG,
        now: NOW,
      }).errors.join(' ')
    ).toMatch(/jurisdiction/);
    expect(
      computeDeadline({
        detectedAt: '2026-12-01T10:00:00Z',
        notifiedResponsibleAt: '2026-12-01T10:00:00Z',
        config: null,
        now: NOW,
      }).errors.join(' ')
    ).toMatch(/object/);
    expect(addHours(new Date('2026-01-01T00:00:00Z'), 72).toISOString()).toBe(
      '2026-01-04T00:00:00.000Z'
    );
  });
});

describe('runbook validation (tasks 1.2, 1.3, 1.4, 1.5)', () => {
  it('passes the sample record within the 15-business-day deadline', () => {
    const result = validateBreachRecord({
      record: SAMPLE,
      config: CONFIG,
      now: NOW,
    });
    expect(result.verdict).toBe('PASS');
    expect(result.errors).toEqual([]);
    expect(result.jurisdiction).toBe('CO');
    expect(result.clockStartAt).toBe('2026-12-01T11:00:00.000Z');
    expect(result.deadlineAt).toBe('2026-12-23T11:00:00.000Z');
    expect(result.checks).toEqual({
      jurisdiction: true,
      deadline: true,
      roles: true,
      route: true,
      dataSubject: true,
    });
    expect(result.roleReports).toEqual([
      {
        role: 'controller',
        reported: true,
        reportedAt: '2026-12-10T15:00:00.000Z',
        withinDeadline: true,
      },
      {
        role: 'processor',
        reported: true,
        reportedAt: '2026-12-11T15:00:00.000Z',
        withinDeadline: true,
      },
    ]);
    expect(DATA_SUBJECT_DECISIONS).toContain(result.dataSubjectDecision);
    expect(REPORT_ROUTES).toContain(result.route);
  });

  it('defaults jurisdiction to Colombia when absent', () => {
    const copy = record();
    delete copy.jurisdiction;
    const result = validateBreachRecord({
      record: copy,
      config: CONFIG,
      now: NOW,
    });
    expect(result.verdict).toBe('PASS');
    expect(result.jurisdiction).toBe('CO');
  });

  it('requires both Responsable and Encargado to report independently', () => {
    for (const roles of [
      { controller: { reports: true, reportedAt: '2026-12-10T15:00:00Z' } },
      { processor: { reports: true, reportedAt: '2026-12-10T15:00:00Z' } },
      {
        controller: { reports: false, reportedAt: '2026-12-10T15:00:00Z' },
        processor: { reports: true, reportedAt: '2026-12-10T15:00:00Z' },
      },
      {
        controller: { reports: true, reportedAt: '2026-12-10T15:00:00Z' },
        processor: { reports: false },
      },
    ]) {
      const result = validateBreachRecord({
        record: record({ roles }),
        config: CONFIG,
        now: NOW,
      });
      expect(result.verdict).toBe('FAIL');
      expect(result.errors.join(' ')).toMatch(
        /non-substitutive|role (controller|processor)/
      );
    }
  });

  it('allows pending reports before the deadline and fails overdue reports', () => {
    const pendingRecord = record({
      roles: {
        controller: { reports: true },
        processor: { reports: true },
      },
    });
    const before = validateBreachRecord({
      record: pendingRecord,
      config: CONFIG,
      now: NOW,
    });
    expect(before.verdict).toBe('PASS');
    expect(before.roleReports.every((r) => r.reported === false)).toBe(true);

    const after = validateBreachRecord({
      record: pendingRecord,
      config: CONFIG,
      now: new Date('2026-12-24T12:00:00Z'),
    });
    expect(after.verdict).toBe('FAIL');
    expect(after.errors.join(' ')).toMatch(/overdue/);
  });

  it('fails reports after the deadline, before clock start, future or invalid', () => {
    for (const [reportedAt, now, expected] of [
      [
        '2026-12-24T15:00:00Z',
        new Date('2026-12-25T00:00:00Z'),
        /after deadline/,
      ],
      ['2026-12-01T09:00:00Z', NOW, /before clockStartAt/],
      ['2026-12-30T15:00:00Z', NOW, /future/],
      ['bad', NOW, /invalid reportedAt/],
    ]) {
      const result = validateBreachRecord({
        record: record({
          roles: {
            controller: { reports: true, reportedAt },
            processor: { reports: true, reportedAt: '2026-12-11T15:00:00Z' },
          },
        }),
        config: CONFIG,
        now,
      });
      expect(result.verdict).toBe('FAIL');
      expect(result.errors.join(' ')).toMatch(expected);
    }
  });

  it('enforces RNBD vs SIC form route', () => {
    const rnbd = validateBreachRecord({
      record: record({ route: 'rnbd', rnbdRegistered: true }),
      config: CONFIG,
      now: NOW,
    });
    expect(rnbd.verdict).toBe('PASS');
    expect(rnbd.checks.route).toBe(true);

    const form = validateBreachRecord({
      record: record({ route: 'sic_form', rnbdRegistered: false }),
      config: CONFIG,
      now: NOW,
    });
    expect(form.verdict).toBe('PASS');

    for (const [route, rnbdRegistered, expected] of [
      ['rnbd', false, /sic_form/],
      ['sic_form', true, /RNBD/],
      ['email', true, /rnbd or sic_form/],
      ['rnbd', 'yes', /boolean/],
      [undefined, false, /rnbd or sic_form/],
    ]) {
      const result = validateBreachRecord({
        record: record({ route, rnbdRegistered }),
        config: CONFIG,
        now: NOW,
      });
      expect(result.verdict).toBe('FAIL');
      expect(result.errors.join(' ')).toMatch(expected);
    }
  });

  it('evaluates data-subject notification case-by-case with reasoning', () => {
    for (const decision of ['notify', 'not_notify', 'pending']) {
      const copy = record();
      copy.dataSubjectNotification = {
        decision,
        reasoning: 'Evaluacion caso a caso documentada.',
      };
      expect(
        validateBreachRecord({ record: copy, config: CONFIG, now: NOW }).verdict
      ).toBe('PASS');
    }
    for (const [dsn, expected] of [
      [undefined, /dataSubjectNotification/],
      [{ decision: 'notify', reasoning: '' }, /reasoning/],
      [{ decision: 'later', reasoning: 'x' }, /decision/],
      [
        { decision: 'notify', reasoning: 'x', notifiedAt: 'bad' },
        /notifiedAt is invalid/,
      ],
      [
        {
          decision: 'notify',
          reasoning: 'x',
          notifiedAt: '2026-12-30T00:00:00Z',
        },
        /future/,
      ],
      [
        {
          decision: 'not_notify',
          reasoning: 'x',
          notifiedAt: '2026-12-03T00:00:00Z',
        },
        /requires decision notify/,
      ],
      [
        {
          decision: 'notify',
          reasoning: 'x',
          decidedAt: '2026-12-30T00:00:00Z',
        },
        /decidedAt cannot be in the future/,
      ],
    ]) {
      const copy = record();
      copy.dataSubjectNotification = dsn;
      const result = validateBreachRecord({
        record: copy,
        config: CONFIG,
        now: NOW,
      });
      expect(result.verdict).toBe('FAIL');
      expect(result.errors.join(' ')).toMatch(expected);
    }
  });

  it('handles jurisdiction mapping and localDpaMapping requirements', () => {
    const euRecord = record({
      jurisdiction: 'EU',
      detectedAt: '2026-12-01T10:00:00Z',
      notifiedResponsibleAt: '2026-12-01T10:00:00Z',
      roles: {
        controller: { reports: true, reportedAt: '2026-12-02T10:00:00Z' },
        processor: { reports: true, reportedAt: '2026-12-02T10:00:00Z' },
      },
      dataSubjectNotification: {
        decision: 'pending',
        reasoning: 'Evaluacion en curso.',
      },
    });
    const eu = validateBreachRecord({
      record: euRecord,
      config: CONFIG,
      now: NOW,
    });
    expect(eu.verdict).toBe('PASS');
    expect(eu.deadlineAt).toBe('2026-12-04T10:00:00.000Z');

    const us = validateBreachRecord({
      record: record({ jurisdiction: 'US' }),
      config: CONFIG,
      now: NOW,
    });
    expect(us.verdict).toBe('PASS');
    expect(us.checks.deadline).toBe('N/A');

    const unknownWithoutMapping = validateBreachRecord({
      record: record({ jurisdiction: 'MX' }),
      config: CONFIG,
      now: NOW,
    });
    expect(unknownWithoutMapping.verdict).toBe('FAIL');
    expect(unknownWithoutMapping.errors.join(' ')).toMatch(/localDpaMapping/);

    const unknownWithMapping = validateBreachRecord({
      record: record({
        jurisdiction: 'MX',
        localDpaMapping:
          'LFPDPPP: aviso a la autoridad cuando aplique; confirmar con counsel.',
      }),
      config: CONFIG,
      now: NOW,
    });
    expect(unknownWithMapping.verdict).toBe('PASS');
    expect(unknownWithMapping.checks.deadline).toBe('N/A');
  });

  it('rejects missing or invalid core fields', () => {
    for (const [overrides, expected] of [
      [{ incidentId: '' }, /incidentId/],
      [{ detectedAt: 'bad' }, /detectedAt/],
      [{ notifiedResponsibleAt: 'bad' }, /notifiedResponsibleAt/],
      [{ notifiedResponsibleAt: '2026-11-30T10:00:00Z' }, /before detectedAt/],
      [{ detectedAt: '2026-12-30T10:00:00Z' }, /future/],
      [{ notifiedResponsibleAt: '2026-12-30T10:00:00Z' }, /future/],
    ]) {
      const result = validateBreachRecord({
        record: record(overrides),
        config: CONFIG,
        now: NOW,
      });
      expect(result.verdict).toBe('FAIL');
      expect(result.errors.join(' ')).toMatch(expected);
    }
    expect(
      validateBreachRecord({ record: null, config: CONFIG, now: NOW }).verdict
    ).toBe('FAIL');
    expect(
      validateBreachRecord({ record: SAMPLE, config: CONFIG, now: 'bad' })
        .verdict
    ).toBe('FAIL');
    expect(
      validateBreachRecord({ record: SAMPLE, config: null, now: NOW }).verdict
    ).toBe('FAIL');
  });
});

describe('CLI and evidence', () => {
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

  it('validate writes the evidence report on PASS', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'report.json');
    const result = runCli([
      'validate',
      '--record',
      SAMPLE_PATH,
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
    expect(report.deadlineAt).toBe('2026-12-23T11:00:00.000Z');
    expect(report.generatedAt).toBe(NOW.toISOString());
    expect(report.incidentId).toBe(SAMPLE.incidentId);
  });

  it('validate exits 1 on FAIL and 2 on bad args/files', () => {
    const dir = tmpDir();
    const badRecord = record({ route: 'rnbd', rnbdRegistered: false });
    const badPath = path.join(dir, 'bad.json');
    fs.writeFileSync(badPath, JSON.stringify(badRecord));
    expect(
      runCli(['validate', '--record', badPath, '--now', NOW.toISOString()])
        .status
    ).toBe(1);
    expect(
      runCli(['validate', '--record', path.join(dir, 'missing.json')]).status
    ).toBe(2);
    expect(runCli(['validate']).status).toBe(2);
    expect(
      runCli(['validate', '--record', SAMPLE_PATH, '--now', 'bad']).status
    ).toBe(2);
    expect(runCli(['unknown']).status).toBe(2);
  });

  it('deadline prints and stores the 15-business-day deadline', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'deadline.json');
    const result = runCli([
      'deadline',
      '--detected-at',
      SAMPLE.detectedAt,
      '--notified-at',
      SAMPLE.notifiedResponsibleAt,
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/2026-12-23T11:00:00.000Z/);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(DEADLINE_KIND);
    expect(report.jurisdiction).toBe('CO');
    expect(report.deadlineAt).toBe('2026-12-23T11:00:00.000Z');
    expect(report.deadlineBusinessDays).toBe(15);
    expect(report.clockStartAt).toBe('2026-12-01T11:00:00.000Z');
  });

  it('deadline exits 2 on bad or missing inputs', () => {
    expect(runCli(['deadline']).status).toBe(2);
    expect(
      runCli(['deadline', '--detected-at', 'bad', '--now', NOW.toISOString()])
        .status
    ).toBe(2);
    expect(
      runCli([
        'deadline',
        '--detected-at',
        SAMPLE.detectedAt,
        '--notified-at',
        '2026-11-01T00:00:00Z',
      ]).status
    ).toBe(2);
    expect(
      runCli([
        'deadline',
        '--detected-at',
        SAMPLE.detectedAt,
        '--config',
        'missing.json',
      ]).status
    ).toBe(2);
  });
});

describe('runbook docs, pipeline box, and scope', () => {
  it('documents all runbook tasks', () => {
    const runbook = fs.readFileSync(
      path.join(
        ROOT,
        'docs',
        'security',
        'data-breach-notification-runbook.md'
      ),
      'utf8'
    );
    expect(runbook).toMatch(/15 d[ií]as h[áa]biles|15 business days/i);
    expect(runbook).toMatch(/Responsable/);
    expect(runbook).toMatch(/Encargado/);
    expect(runbook).toMatch(/no sustitutiv|non-substitutive/i);
    expect(runbook).toMatch(/RNBD/);
    expect(runbook).toMatch(/formulario SIC|SIC form/i);
    expect(runbook).toMatch(/Colombia/);
    expect(runbook).toMatch(/GDPR.*72|72.*GDPR/);
    expect(runbook).toMatch(/DPA local|local DPA/);
    expect(runbook).toMatch(/caso a caso|case-by-case/i);
    expect(runbook).toMatch(
      /no hay plazo legal general|sin plazo legal general|no general legal deadline/i
    );
    expect(runbook).toMatch(/razonamiento|reasoning/i);
    expect(runbook).toMatch(/counsel|asesoria legal/i);
    const changeDoc = fs.readFileSync(
      path.join(
        ROOT,
        'docs',
        'ci-cd',
        'stage11-data-breach-notification-sic.md'
      ),
      'utf8'
    );
    expect(changeDoc).toMatch(/breach-notification\.mjs/);
    expect(changeDoc).toMatch(/2\.3/);
    expect(changeDoc).toMatch(/pendiente|counsel/i);
  });

  it('marks the pipeline box exists and does not add a deploy job', () => {
    const pipeline = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'ci-cd-pipeline-empresarial.md'),
      'utf8'
    );
    expect(pipeline).toMatch(
      /cd-stage11-data-breach-notification-sic \[BLOCKING\] \(exists\)/
    );
    const deploy = fs.readFileSync(
      path.join(ROOT, '.github', 'workflows', 'deploy.yml'),
      'utf8'
    );
    expect(deploy).not.toMatch(/breach-notification/);
    const tasks = fs.readFileSync(
      path.join(
        ROOT,
        'openspec',
        'changes',
        'cd-stage11-data-breach-notification-sic',
        'tasks.md'
      ),
      'utf8'
    );
    expect(tasks).toMatch(/^- \[x\] 1\.1/m);
    expect(tasks).toMatch(/^- \[x\] 1\.5/m);
    expect(tasks).toMatch(/^- \[x\] 2\.1/m);
    expect(tasks).toMatch(/^- \[x\] 2\.2/m);
    expect(tasks).toMatch(/^- \[ \] 2\.3/m);
  });
});
