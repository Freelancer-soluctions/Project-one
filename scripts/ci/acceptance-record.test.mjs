import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  evaluateAcceptanceRecord,
  parseJunit,
  verifyAcceptanceRecord,
} from './acceptance-record.mjs';

const REQUIREMENTS = {
  requirements: [
    { id: 'RN-AUTH-001', description: 'login' },
    { id: 'RN-ORD-009', description: 'auth fail-closed' },
  ],
};

const JUNIT_OK = `<testsuites>
  <testsuite name="regression">
    <testcase name="login valid @RN-AUTH-001" classname="login.spec.js"/>
    <testcase name="unauthenticated redirect @RN-ORD-009" classname="orders-view.spec.js"/>
  </testsuite>
</testsuites>`;

const SIGNED = {
  approvedBy: 'qa.stakeholder@example.com',
  approvedAt: '2026-12-15T10:00:00.000Z',
  checklist: [
    { id: 'manual.login', checked: true },
    { id: 'manual.orders', checked: true },
  ],
};

describe('parseJunit', () => {
  it('extracts testcases, failure/skipped flags and requirement tags', () => {
    const xml = `<testsuite>
      <testcase name="ok @RN-AUTH-001" classname="a.spec.js"/>
      <testcase name="fail @RN-ORD-009" classname="b.spec.js"><failure message="x"/></testcase>
      <testcase name="skip @RN-ORD-009" classname="b.spec.js"><skipped/></testcase>
    </testsuite>`;
    const cases = parseJunit(xml);
    expect(cases).toHaveLength(3);
    expect(cases[0]).toMatchObject({
      failed: false,
      skipped: false,
      tags: ['RN-AUTH-001'],
    });
    expect(cases[1]).toMatchObject({ failed: true, tags: ['RN-ORD-009'] });
    expect(cases[2]).toMatchObject({ skipped: true, tags: ['RN-ORD-009'] });
  });

  it('returns empty for non-XML input', () => {
    expect(parseJunit(undefined)).toEqual([]);
  });
});

describe('evaluateAcceptanceRecord', () => {
  it('passes when every requirement has a passing tagged test and signoff is complete', () => {
    const result = evaluateAcceptanceRecord({
      requirements: REQUIREMENTS,
      junitXml: JUNIT_OK,
      signoff: SIGNED,
      generatedAt: '2026-12-15T11:00:00.000Z',
    });
    expect(result.complete).toBe(true);
    expect(result.missing).toEqual([]);
    expect(result.record.automated.requirements).toHaveLength(2);
    expect(result.record.manual.approvedBy).toBe(SIGNED.approvedBy);
    expect(verifyAcceptanceRecord(result.record)).toEqual([]);
  });

  it('fails closed when manual signoff is missing', () => {
    const result = evaluateAcceptanceRecord({
      requirements: REQUIREMENTS,
      junitXml: JUNIT_OK,
      signoff: null,
    });
    expect(result.complete).toBe(false);
    expect(result.missing.join(' ')).toContain('falta sign-off manual');
    expect(verifyAcceptanceRecord(result.record).length).toBeGreaterThan(0);
  });

  it('fails closed when a checklist item is unchecked or approver is empty', () => {
    const result = evaluateAcceptanceRecord({
      requirements: REQUIREMENTS,
      junitXml: JUNIT_OK,
      signoff: {
        approvedBy: ' ',
        approvedAt: 'not-a-date',
        checklist: [{ id: 'manual.login', checked: false }],
      },
    });
    expect(result.complete).toBe(false);
    expect(result.missing.join(' ')).toContain('approvedBy');
    expect(result.missing.join(' ')).toContain('approvedAt');
    expect(result.missing.join(' ')).toContain('sin marcar');
  });

  it('fails closed when an automated UAT test fails or is skipped', () => {
    const failedXml = `<testsuite>
      <testcase name="login @RN-AUTH-001" classname="a.spec.js"><failure/></testcase>
      <testcase name="orders @RN-ORD-009" classname="b.spec.js"/>
    </testsuite>`;
    const result = evaluateAcceptanceRecord({
      requirements: REQUIREMENTS,
      junitXml: failedXml,
      signoff: SIGNED,
    });
    expect(result.complete).toBe(false);
    expect(result.missing.join(' ')).toContain('RN-AUTH-001');
  });

  it('fails closed when a PRD requirement has no tagged test', () => {
    const partialXml = `<testsuite>
      <testcase name="login @RN-AUTH-001" classname="a.spec.js"/>
    </testsuite>`;
    const result = evaluateAcceptanceRecord({
      requirements: REQUIREMENTS,
      junitXml: partialXml,
      signoff: SIGNED,
    });
    expect(result.complete).toBe(false);
    expect(result.missing.join(' ')).toContain('RN-ORD-009 sin test');
  });

  it('fails closed with an empty requirements manifest', () => {
    const result = evaluateAcceptanceRecord({
      requirements: [],
      junitXml: JUNIT_OK,
      signoff: SIGNED,
    });
    expect(result.complete).toBe(false);
    expect(result.missing.join(' ')).toContain('manifiesto');
  });
});

describe('evaluateAcceptanceRecord (SoD)', () => {
  it('records approver, approver_actor and timestamp in the acceptance record', () => {
    const result = evaluateAcceptanceRecord({
      requirements: REQUIREMENTS,
      junitXml: JUNIT_OK,
      signoff: SIGNED,
      actor: 'release-bot',
      author: 'dev-author',
      runId: '12345',
    });
    expect(result.complete).toBe(true);
    expect(result.record.manual).toMatchObject({
      approver: SIGNED.approvedBy,
      approver_actor: 'release-bot',
      timestamp: SIGNED.approvedAt,
    });
    expect(result.record.sodException).toBeNull();
    expect(verifyAcceptanceRecord(result.record)).toEqual([]);
  });

  it('records a SoD exception when the approver equals the author', () => {
    const result = evaluateAcceptanceRecord({
      requirements: REQUIREMENTS,
      junitXml: JUNIT_OK,
      signoff: { ...SIGNED, approvedBy: 'same-person' },
      actor: 'same-person',
      author: 'same-person',
      runId: '12345',
    });
    expect(result.complete).toBe(true);
    expect(result.record.sodException).toMatchObject({
      id: 'sod-12345',
      type: 'sod-exception',
      owner: 'same-person',
      deadline: '2027-03-15',
      created: '2026-12-15',
      approver: 'same-person',
      approver_actor: 'same-person',
      timestamp: SIGNED.approvedAt,
      mandatory: false,
    });
    expect(result.record.sodException.reason).toContain('AC-5');
    expect(verifyAcceptanceRecord(result.record)).toEqual([]);
  });

  it('marks the SoD exception as mandatory when AC-5 is required', () => {
    const result = evaluateAcceptanceRecord({
      requirements: REQUIREMENTS,
      junitXml: JUNIT_OK,
      signoff: { ...SIGNED, approvedBy: 'same-person' },
      author: 'same-person',
      runId: '12345',
      sodRequired: true,
    });
    expect(result.record.sodException.mandatory).toBe(true);
  });

  it('fails verification when approver equals author without a SoD exception', () => {
    const result = evaluateAcceptanceRecord({
      requirements: REQUIREMENTS,
      junitXml: JUNIT_OK,
      signoff: SIGNED,
      actor: 'author-user',
      author: 'author-user',
    });
    const tampered = {
      ...result.record,
      sodException: null,
    };
    expect(verifyAcceptanceRecord(tampered).join(' ')).toContain('SoD');
  });

  it('fails verification when the SoD exception lacks owner, deadline or reason', () => {
    const result = evaluateAcceptanceRecord({
      requirements: REQUIREMENTS,
      junitXml: JUNIT_OK,
      signoff: SIGNED,
      author: 'qa.stakeholder@example.com',
    });
    const tampered = {
      ...result.record,
      sodException: { ...result.record.sodException, owner: '', reason: '' },
    };
    const errors = verifyAcceptanceRecord(tampered).join(' ');
    expect(errors).toContain('owner');
    expect(errors).toContain('reason');

    const badDeadline = {
      ...result.record,
      sodException: { ...result.record.sodException, deadline: 'tomorrow' },
    };
    expect(verifyAcceptanceRecord(badDeadline).join(' ')).toContain('deadline');
  });
});

describe('acceptance record workflow wiring (SoD + Stage 9 delivery)', () => {
  const deploy = parse(
    readFileSync(
      new URL('../../.github/workflows/deploy.yml', import.meta.url),
      'utf8'
    )
  );
  const jobText = JSON.stringify(deploy.jobs['governance-acceptance-record']);
  const productionText = JSON.stringify(deploy.jobs['deploy-production']);

  it('passes actor, author and run id to the acceptance record generator', () => {
    expect(jobText).toContain('ACTOR');
    expect(jobText).toContain('AUTHOR');
    expect(jobText).toContain('--actor');
    expect(jobText).toContain('--author');
    expect(jobText).toContain('--run-id');
    expect(jobText).toContain('SOD_AC5_REQUIRED');
  });

  it('delivers record + manifest to Stage 9 and verifies the SoD fields', () => {
    expect(jobText).toContain('acceptance-record.json');
    expect(jobText).toContain('uat-requirements.json');
    expect(productionText).toContain('acceptance-record-');
    expect(productionText).toContain('acceptance-record.mjs --verify');
  });
});
