import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MINUTES_PER_RUN,
  DEFAULT_MONTHLY_BUDGET_MINUTES,
  DAYS_PER_MONTH,
  evaluateSyntheticMonitoring,
  extractCron,
  parseCronRunsPerDay,
} from './synthetic-monitoring-probe.mjs';

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const workflow = readFileSync(
  path.join(REPO_ROOT, '.github/workflows/synthetic-monitoring.yml'),
  'utf8'
);

const SMOKE_SPEC = `import { adminCredentials } from '../fixtures/test-data.js';
test('login @smoke', async () => {});`;

describe('cd-stage11-synthetic-activation', () => {
  it('activates the schedule block with the 6 h cron', () => {
    expect(workflow).toMatch(/^ {2}schedule:\s*$/m);
    expect(workflow).toMatch(/^\s*-\s*cron:\s*'0 \*\/6 \* \* \*'\s*$/m);
    expect(extractCron(workflow)).toBe('0 */6 * * *');
  });

  it('keeps the 6 h cadence inside the budget (~600 min/mes)', () => {
    const runsPerDay = parseCronRunsPerDay(extractCron(workflow));
    const monthlyMinutes =
      runsPerDay * DAYS_PER_MONTH * DEFAULT_MINUTES_PER_RUN;
    expect(runsPerDay).toBe(4);
    expect(monthlyMinutes).toBe(600);
    expect(monthlyMinutes).toBeLessThanOrEqual(DEFAULT_MONTHLY_BUDGET_MINUTES);
  });

  it('gates the scheduled job on vars.SYNTHETIC_MONITORING_ENABLED', () => {
    expect(workflow).toContain(
      "if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'"
    );
    expect(workflow).toMatch(/^ {2}workflow_dispatch:\s*$/m);
  });

  it('uses the Playwright @smoke workflow and not Checkly Hobby', () => {
    expect(workflow).toContain('--grep @smoke');
    expect(workflow).not.toMatch(/checkly/i);
  });

  it('passes the Stage 7 probe against the real workflow', () => {
    const result = evaluateSyntheticMonitoring({
      workflowText: workflow,
      smokeFiles: [SMOKE_SPEC],
    });
    expect(result.ok).toBe(true);
    expect(result.frequency).toMatchObject({
      cron: '0 */6 * * *',
      runsPerDay: 4,
      monthlyMinutes: 600,
    });
  });
});
