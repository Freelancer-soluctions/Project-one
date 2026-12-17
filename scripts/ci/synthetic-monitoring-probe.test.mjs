import { describe, expect, it } from 'vitest';
import {
  evaluateSyntheticMonitoring,
  extractCron,
  parseCronRunsPerDay,
} from './synthetic-monitoring-probe.mjs';

const VALID_WORKFLOW = `
name: Synthetic Monitoring
on:
  workflow_dispatch:
  # schedule:
  #   - cron: '0 */6 * * *'
jobs:
  synthetic:
    if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'
    steps:
      - run: npx playwright install --with-deps chromium
      - run: npx playwright test --grep @smoke
      - uses: actions/upload-artifact@v7
        if: failure()
`;

const SMOKE_SPEC = `import { adminCredentials } from '../fixtures/test-data.js';
test('login @smoke', async () => {});`;

describe('parseCronRunsPerDay', () => {
  it('parses every 6 hours as 4 runs/day', () => {
    expect(parseCronRunsPerDay('0 */6 * * *')).toBe(4);
  });

  it('parses hourly as 24 runs/day and daily as 1', () => {
    expect(parseCronRunsPerDay('0 * * * *')).toBe(24);
    expect(parseCronRunsPerDay('0 0 * * *')).toBe(1);
  });

  it('rejects invalid cron expressions', () => {
    expect(() => parseCronRunsPerDay('0 */6 * *')).toThrow('cron inválido');
    expect(() => parseCronRunsPerDay('0 25 * * *')).toThrow('rango de hora');
  });
});

describe('extractCron', () => {
  it('extracts a commented schedule cron', () => {
    expect(extractCron(VALID_WORKFLOW)).toBe('0 */6 * * *');
  });

  it('returns null when no cron exists', () => {
    expect(extractCron('name: x')).toBeNull();
  });
});

describe('evaluateSyntheticMonitoring', () => {
  it('passes with 6h schedule commented, gate, @smoke reuse and fixtures', () => {
    const result = evaluateSyntheticMonitoring({
      workflowText: VALID_WORKFLOW,
      smokeFiles: [SMOKE_SPEC],
    });
    expect(result.ok).toBe(true);
    expect(result.frequency).toMatchObject({
      cron: '0 */6 * * *',
      runsPerDay: 4,
      monthlyMinutes: 600,
    });
  });

  it('fails closed when cron is hourly (exceeds 2000 min budget)', () => {
    const hourly = VALID_WORKFLOW.replace('0 */6 * * *', '0 * * * *');
    const result = evaluateSyntheticMonitoring({
      workflowText: hourly,
      smokeFiles: [SMOKE_SPEC],
    });
    expect(result.ok).toBe(false);
    expect(result.frequency.monthlyMinutes).toBe(3600);
    expect(result.errors.join(' ')).toContain('excede el presupuesto');
  });

  it('fails closed when gate, @smoke or failure artifact are missing', () => {
    const broken = VALID_WORKFLOW.replace(
      "if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'",
      'if: true'
    )
      .replace('--grep @smoke', '--grep @critical')
      .replace('if: failure()', 'if: always()');
    const result = evaluateSyntheticMonitoring({
      workflowText: broken,
      smokeFiles: [SMOKE_SPEC],
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('gate ausente');
    expect(result.errors.join(' ')).toContain('--grep @smoke');
    expect(result.errors.join(' ')).toContain('if: failure()');
  });

  it('fails closed when workflow is missing', () => {
    const result = evaluateSyntheticMonitoring({
      workflowText: '',
      smokeFiles: [SMOKE_SPEC],
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('ausente');
  });

  it('fails closed when there are no @smoke tests or they do not use fixtures', () => {
    const noSmoke = evaluateSyntheticMonitoring({
      workflowText: VALID_WORKFLOW,
      smokeFiles: ['test("login @critical")'],
    });
    expect(noSmoke.ok).toBe(false);
    expect(noSmoke.errors.join(' ')).toContain('no existen tests @smoke');

    const noFixtures = evaluateSyntheticMonitoring({
      workflowText: VALID_WORKFLOW,
      smokeFiles: ['test("login @smoke"); // hardcoded data'],
    });
    expect(noFixtures.ok).toBe(false);
    expect(noFixtures.errors.join(' ')).toContain('fixtures aislados');
  });

  it('fails closed when another hardcoded-data smoke spec is added', () => {
    const result = evaluateSyntheticMonitoring({
      workflowText: VALID_WORKFLOW,
      smokeFiles: [SMOKE_SPEC, 'test("new smoke @smoke")'],
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('1 spec(s) @smoke');
  });
});
