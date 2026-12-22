import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG_PATH,
  REPORT_KIND,
  REQUIRED_ACTION_FIELDS,
  REQUIRED_SECTIONS,
  REQUIRED_TRIGGERS,
  SERVICES,
  VALIDATION_KIND,
  validateConfig,
  validatePostmortem,
  verifyPostmortemProcess,
} from './postmortem-process.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CLI = path.join(ROOT, 'scripts', 'ci', 'postmortem-process.mjs');
const CONFIG_PATH = path.join(ROOT, DEFAULT_CONFIG_PATH);
const CONFIG = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
const SAMPLE_PATH = path.join(ROOT, CONFIG.sampleIncident.json);
const SAMPLE = JSON.parse(fs.readFileSync(SAMPLE_PATH, 'utf8'));
const NOW = new Date('2026-12-21T12:00:00Z');

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs)
    fs.rmSync(dir, { recursive: true, force: true });
});

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'postmortem-'));
  createdDirs.push(dir);
  return dir;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function sample(overrides = {}) {
  return { ...clone(SAMPLE), ...overrides };
}

describe('postmortem triggers and thresholds (task 1.1)', () => {
  it('defines the 5 SRE triggers with thresholds per service', () => {
    expect(validateConfig(CONFIG)).toEqual([]);
    expect(CONFIG.triggers.map((trigger) => trigger.id)).toEqual(
      REQUIRED_TRIGGERS
    );
    for (const trigger of CONFIG.triggers) {
      for (const service of SERVICES) {
        const thresholds = trigger.thresholds[service];
        expect(thresholds).toBeTypeOf('object');
        expect(Object.keys(thresholds).length).toBeGreaterThan(0);
        for (const value of Object.values(thresholds)) {
          expect(Number.isFinite(value)).toBe(true);
          expect(value).toBeGreaterThanOrEqual(0);
        }
      }
    }
    expect(CONFIG.services).toEqual(['api', 'web', 'database']);
  });

  it('rejects missing triggers, services, or per-service thresholds', () => {
    const cases = [
      [(c) => (c.triggers = c.triggers.slice(0, 4)), /5 SRE triggers/],
      [(c) => (c.triggers[0].id = 'other'), /trigger ids must be/],
      [
        (c) => delete c.triggers[1].thresholds.database,
        /thresholds for database/,
      ],
      [
        (c) => (c.triggers[2].thresholds.api.minInterventions = -1),
        /non-negative/,
      ],
      [(c) => (c.triggers[3].name = ''), /must have a name/],
      [(c) => (c.services = ['api']), /services must be/],
    ];
    for (const [mutate, expected] of cases) {
      const config = clone(CONFIG);
      mutate(config);
      expect(validateConfig(config).join(' ')).toMatch(expected);
    }
    expect(validateConfig(null).join(' ')).toMatch(/object/);
  });
});

describe('postmortem template and no-PII rule (task 1.2)', () => {
  it('declares impact, timeline, cause, 5-whys and delays sections', () => {
    expect(CONFIG.template.requiredSections).toEqual(REQUIRED_SECTIONS);
    const templateText = fs.readFileSync(
      path.join(ROOT, CONFIG.template.path),
      'utf8'
    );
    for (const section of REQUIRED_SECTIONS) {
      expect(templateText).toContain(CONFIG.template.sectionHeadings[section]);
    }
    expect(templateText).toMatch(/blameless/i);
    expect(templateText).toMatch(/PII/);
    expect(CONFIG.noPII.required).toBe(true);
  });

  it('rejects a config without template sections or no-PII rule', () => {
    const cases = [
      [(c) => (c.template.path = ''), /template\.path/],
      [(c) => (c.template.requiredSections = ['impact']), /requiredSections/],
      [
        (c) => delete c.template.sectionHeadings.fiveWhys,
        /sectionHeadings\.fiveWhys/,
      ],
      [(c) => (c.noPII.required = false), /noPII\.required/],
      [(c) => (c.noPII.note = ''), /noPII\.note/],
    ];
    for (const [mutate, expected] of cases) {
      const config = clone(CONFIG);
      mutate(config);
      expect(validateConfig(config).join(' ')).toMatch(expected);
    }
  });
});

describe('anyone-can-request rule (task 1.3)', () => {
  it('allows any requester without mandatory justification', () => {
    expect(CONFIG.anyoneCanRequest.allowed).toBe(true);
    expect(CONFIG.anyoneCanRequest.justificationRequired).toBe(false);
    expect(CONFIG.anyoneCanRequest.note).toMatch(/cualquier persona/i);
    const template = fs.readFileSync(
      path.join(ROOT, CONFIG.template.path),
      'utf8'
    );
    expect(template).toMatch(/cualquiera puede pedirlo/i);
  });

  it('rejects a config that restricts or requires justification', () => {
    const cases = [
      [(c) => (c.anyoneCanRequest.allowed = false), /allowed must be true/],
      [
        (c) => (c.anyoneCanRequest.justificationRequired = true),
        /justificationRequired must be false/,
      ],
      [(c) => (c.anyoneCanRequest.note = ''), /anyoneCanRequest\.note/],
    ];
    for (const [mutate, expected] of cases) {
      const config = clone(CONFIG);
      mutate(config);
      expect(validateConfig(config).join(' ')).toMatch(expected);
    }
  });
});

describe('review gate owner and timeline (task 1.4)', () => {
  it('defines owner, required review, and review/close timelines', () => {
    expect(CONFIG.reviewGate.owner).toBe('engineering-manager');
    expect(CONFIG.reviewGate.requiredBeforeClose).toBe(true);
    expect(CONFIG.reviewGate.timelineDays).toBeGreaterThan(0);
    expect(CONFIG.reviewGate.closeTimelineDays).toBeGreaterThanOrEqual(
      CONFIG.reviewGate.timelineDays
    );
  });

  it('rejects a config without owner, required review, or valid timelines', () => {
    const cases = [
      [(c) => (c.reviewGate.owner = ''), /reviewGate\.owner/],
      [
        (c) => (c.reviewGate.requiredBeforeClose = false),
        /requiredBeforeClose/,
      ],
      [(c) => (c.reviewGate.timelineDays = 0), /timelineDays/],
      [(c) => (c.reviewGate.closeTimelineDays = 0), /closeTimelineDays/],
      [
        (c) => {
          c.reviewGate.timelineDays = 20;
          c.reviewGate.closeTimelineDays = 10;
        },
        /cannot exceed closeTimelineDays/,
      ],
    ];
    for (const [mutate, expected] of cases) {
      const config = clone(CONFIG);
      mutate(config);
      expect(validateConfig(config).join(' ')).toMatch(expected);
    }
  });
});

describe('action items with owner, date and measurable criteria (task 1.5)', () => {
  it('requires owner, dueDate and measurableCriteria', () => {
    expect(CONFIG.actionItems.requiredFields).toEqual(REQUIRED_ACTION_FIELDS);
    expect(CONFIG.actionItems.dueDateMaxDays).toBeGreaterThan(0);
  });

  it('rejects a config without the required action fields', () => {
    const cases = [
      [
        (c) => (c.actionItems.requiredFields = ['owner']),
        /requiredFields must be/,
      ],
      [(c) => (c.actionItems.dueDateMaxDays = 0), /dueDateMaxDays/],
    ];
    for (const [mutate, expected] of cases) {
      const config = clone(CONFIG);
      mutate(config);
      expect(validateConfig(config).join(' ')).toMatch(expected);
    }
  });

  it('rejects action items missing owner, date, or measurable criteria', () => {
    for (const [overrides, expected] of [
      [{ owner: '' }, /must have owner/],
      [{ dueDate: '' }, /must have dueDate/],
      [{ measurableCriteria: '' }, /must have measurableCriteria/],
      [{ dueDate: 'bad-date' }, /dueDate must be a valid date/],
      [{ dueDate: '2026-12-10' }, /before openedAt/],
      [{ dueDate: '2027-03-01' }, /within 30 days/],
    ]) {
      const postmortem = sample();
      postmortem.actionItems[0] = {
        ...postmortem.actionItems[0],
        ...overrides,
      };
      const result = validatePostmortem({
        postmortem,
        config: CONFIG,
        now: NOW,
      });
      expect(result.verdict).toBe('FAIL');
      expect(result.checks.actionItems).toBe(false);
      expect(result.errors.join(' ')).toMatch(expected);
    }
  });
});

describe('sample incident validation (task 2.3)', () => {
  it('validates the sample incident against the template and rules', () => {
    const result = validatePostmortem({
      postmortem: SAMPLE,
      config: CONFIG,
      now: NOW,
    });
    expect(result.kind).toBe(VALIDATION_KIND);
    expect(result.verdict).toBe('PASS');
    expect(result.advisory).toBe('ADVISORY');
    expect(result.errors).toEqual([]);
    expect(result.checks).toEqual({
      fields: true,
      template: true,
      actionItems: true,
      reviewGate: true,
      noPII: true,
    });
    const markdown = fs.readFileSync(
      path.join(ROOT, CONFIG.sampleIncident.markdown),
      'utf8'
    );
    for (const section of REQUIRED_SECTIONS) {
      expect(markdown).toContain(CONFIG.template.sectionHeadings[section]);
    }
  });

  it('fails on missing fields, unknown service/trigger, or bad severity', () => {
    for (const [overrides, expected] of [
      [{ postmortemId: '' }, /postmortemId/],
      [{ incidentId: '' }, /incidentId/],
      [{ title: '' }, /title/],
      [{ severity: 'SEV9' }, /severity must be SEV1-SEV4/],
      [{ services: [] }, /affected services/],
      [{ services: ['unknown'] }, /unknown service/],
      [{ triggers: [] }, /triggered triggers/],
      [{ triggers: ['unknown'] }, /unknown trigger/],
      [{ requestedBy: '' }, /requestedBy/],
      [{ openedAt: 'bad' }, /openedAt/],
      [{ openedAt: '2027-01-01T00:00:00Z' }, /cannot be in the future/],
    ]) {
      const result = validatePostmortem({
        postmortem: sample(overrides),
        config: CONFIG,
        now: NOW,
      });
      expect(result.verdict).toBe('FAIL');
      expect(result.errors.join(' ')).toMatch(expected);
    }
  });

  it('fails on missing template sections, five-whys count, or delays', () => {
    for (const [overrides, expected] of [
      [{ impact: '' }, /impact section/],
      [{ timeline: [] }, /timeline section/],
      [{ timeline: [{ at: 'bad', event: 'x' }] }, /valid at/],
      [{ timeline: [{ at: '2026-12-18T15:00:00Z', event: '' }] }, /an event/],
      [
        {
          timeline: [
            { at: '2026-12-18T15:10:00Z', event: 'b' },
            { at: '2026-12-18T15:00:00Z', event: 'a' },
          ],
        },
        /chronological/,
      ],
      [{ cause: '' }, /cause section/],
      [{ fiveWhys: ['one'] }, /fiveWhys must contain 5/],
      [{ fiveWhys: ['a', 'b', 'c', 'd', ''] }, /fiveWhys must contain 5/],
      [{ delays: {} }, /delays section/],
      [{ delays: { detection: '', recovery: 'x' } }, /delays section/],
    ]) {
      const result = validatePostmortem({
        postmortem: sample(overrides),
        config: CONFIG,
        now: NOW,
      });
      expect(result.verdict).toBe('FAIL');
      expect(result.checks.template).toBe(false);
      expect(result.errors.join(' ')).toMatch(expected);
    }
  });

  it('requires review by the gate owner before closing within the timeline', () => {
    for (const [review, expected] of [
      [null, /review section is required/],
      [{ ...SAMPLE.review, required: false }, /required must be true/],
      [{ ...SAMPLE.review, reviewer: '' }, /reviewer is required/],
      [{ ...SAMPLE.review, reviewer: 'other-role' }, /review gate owner/],
      [
        { ...SAMPLE.review, reviewedAt: 'bad' },
        /reviewedAt must be a valid date/,
      ],
      [{ ...SAMPLE.review, closedAt: 'bad' }, /closedAt must be a valid date/],
      [
        { ...SAMPLE.review, reviewedAt: '2026-12-30T00:00:00Z' },
        /within 5 days/,
      ],
      [
        {
          ...SAMPLE.review,
          reviewedAt: '2026-12-19T16:00:00Z',
          closedAt: '2026-12-19T15:00:00Z',
        },
        /cannot close before review/,
      ],
      [
        {
          ...SAMPLE.review,
          reviewedAt: '2026-12-19T16:00:00Z',
          closedAt: '2026-12-31T00:00:00Z',
        },
        /close within 10 days/,
      ],
      [{ ...SAMPLE.review, reviewedAt: '2027-01-01T00:00:00Z' }, /future/],
    ]) {
      const result = validatePostmortem({
        postmortem: sample({ review }),
        config: CONFIG,
        now: NOW,
      });
      expect(result.verdict).toBe('FAIL');
      expect(result.checks.reviewGate).toBe(false);
      expect(result.errors.join(' ')).toMatch(expected);
    }
  });

  it('rejects personal data in any field', () => {
    const withPersonalData = sample({ personalData: ['user@example.com'] });
    expect(
      validatePostmortem({
        postmortem: withPersonalData,
        config: CONFIG,
        now: NOW,
      }).errors.join(' ')
    ).toMatch(/personalData/);

    const withEmail = sample({ impact: 'Contacto: usuario@example.com' });
    expect(
      validatePostmortem({
        postmortem: withEmail,
        config: CONFIG,
        now: NOW,
      }).errors.join(' ')
    ).toMatch(/email pattern/);

    const withKey = sample({ email: 'usuario@example.com' });
    expect(
      validatePostmortem({
        postmortem: withKey,
        config: CONFIG,
        now: NOW,
      }).errors.join(' ')
    ).toMatch(/PII field/);
  });
});

describe('repository verification (tasks 1.1-1.5, 2.2)', () => {
  it('passes verify on the real repository', () => {
    const report = verifyPostmortemProcess({
      config: CONFIG,
      root: ROOT,
      now: NOW,
    });
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.errors).toEqual([]);
    expect(report.checks).toMatchObject({
      config: true,
      template: true,
      anyoneCanRequest: true,
      reviewGate: true,
      actionItems: true,
      noPII: true,
      sampleIncident: true,
      docs: true,
      traceability: true,
      noDeployGate: true,
      pipelineBox: true,
    });
  });

  it('fails closed when required files or pipeline mark are missing', () => {
    const dir = tmpDir();
    const missing = verifyPostmortemProcess({
      config: CONFIG,
      root: dir,
      now: NOW,
    });
    expect(missing.verdict).toBe('FAIL');
    expect(missing.checks.template).toBe(false);
    expect(missing.checks.docs).toBe(false);
    expect(missing.checks.pipelineBox).toBe(false);

    const badConfig = clone(CONFIG);
    badConfig.triggers = [];
    const bad = verifyPostmortemProcess({
      config: badConfig,
      root: ROOT,
      now: NOW,
    });
    expect(bad.verdict).toBe('FAIL');
    expect(bad.checks.config).toBe(false);

    expect(
      verifyPostmortemProcess({
        config: CONFIG,
        root: ROOT,
        now: 'bad',
      }).verdict
    ).toBe('FAIL');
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

  it('validate writes a PASS report for the sample and exits 0', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'validation.json');
    const result = runCli([
      'validate',
      '--incident',
      SAMPLE_PATH,
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/PASS/);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(VALIDATION_KIND);
    expect(report.verdict).toBe('PASS');
  });

  it('validate exits 1 on FAIL and 2 on bad args/files', () => {
    const dir = tmpDir();
    const badPath = path.join(dir, 'bad.json');
    const bad = sample({ cause: '' });
    fs.writeFileSync(badPath, JSON.stringify(bad));
    expect(
      runCli(['validate', '--incident', badPath, '--now', NOW.toISOString()])
        .status
    ).toBe(1);
    expect(
      runCli(['validate', '--incident', path.join(dir, 'missing.json')]).status
    ).toBe(2);
    expect(runCli(['validate']).status).toBe(2);
    expect(
      runCli(['validate', '--incident', SAMPLE_PATH, '--now', 'bad']).status
    ).toBe(2);
    expect(runCli(['unknown']).status).toBe(2);
  });

  it('documents the process and marks the pipeline box as existing', () => {
    const doc = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'stage11-postmortem-process.md'),
      'utf8'
    );
    expect(doc).toMatch(/ADVISORY/);
    expect(doc).toMatch(/trigger/i);
    expect(doc).toMatch(/cualquiera|anyone/i);
    expect(doc).toMatch(/review/i);
    expect(doc).toMatch(/PII/i);
    const pipeline = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'ci-cd-pipeline-empresarial.md'),
      'utf8'
    );
    expect(pipeline).toMatch(
      /cd-stage11-postmortem-process \[ADVISORY\] \(exists\)/
    );
  });
});
