import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  ACTION_ROLLBACK,
  ACTION_ROLL_FORWARD,
  HOTFIX_REPORT_KIND,
  REDUCED_CHECKLIST_ITEMS,
  REPORT_KIND,
  evaluateDecision,
  evaluateHotfixChecklist,
  evaluateHotfixMode,
  normalizeChecklist,
} from './stage10-roll-forward-policy.mjs';

const CLI = fileURLToPath(
  new URL('./stage10-roll-forward-policy.mjs', import.meta.url)
);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const deploy = parse(
  fs.readFileSync(path.join(ROOT, '.github/workflows/deploy.yml'), 'utf8')
);

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempDir(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roll-forward-'));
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
        STAGE10_REQUESTED_ACTION: '',
        STAGE10_ROLLBACK_SAFE: '',
        STAGE10_CONTRACT_EXECUTED: '',
        STAGE10_NEW_FORMAT_DATA_WRITTEN: '',
        STAGE10_HOTFIX_FORWARD: '',
        STAGE10_HOTFIX_RECORD: '',
        STAGE10_HOTFIX_CHECKLIST: '',
        STAGE10_HOTFIX_APPROVED_BY: '',
        STAGE10_HOTFIX_DEPLOYED_AT: '',
        STAGE10_HOTFIX_REASON: '',
        STAGE10_TODAY: '',
        STAGE10_POST_REVIEW_COMPLETED_AT: '',
        STAGE10_POST_REVIEW_WAIVER_DEADLINE: '',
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

function validHotfixRecord(overrides = {}) {
  return {
    mode: 'hotfix',
    hotfix: {
      enabled: true,
      reason: 'hotfix urgente',
      emergencyApprovedBy: 'alice',
      deployedAt: '2026-12-19',
      contractExecuted: true,
      checklist: {
        tests: true,
        'security-scan': true,
        'roll-forward-decision': true,
      },
      ...overrides,
    },
  };
}

describe('regla de decision (task 1.1, D1, D2, task 2.1)', () => {
  it('prefers rollback when rollback is safe', () => {
    const result = evaluateDecision({
      rollbackSafe: true,
      contractExecuted: false,
      newFormatDataWritten: false,
    });
    expect(result.kind).toBe(REPORT_KIND);
    expect(result.verdict).toBe('PASS');
    expect(result.requiredAction).toBe(ACTION_ROLLBACK);
    expect(result.requestedAction).toBe(ACTION_ROLLBACK);
    expect(result.rollbackUnsafe).toBe(false);
  });

  it('requires roll-forward when CONTRACT was executed', () => {
    const result = evaluateDecision({ contractExecuted: true });
    expect(result.requiredAction).toBe(ACTION_ROLL_FORWARD);
    expect(result.requestedAction).toBe(ACTION_ROLL_FORWARD);
    expect(result.verdict).toBe('PASS');
    expect(result.reasons.join(' ')).toContain('CONTRACT');
  });

  it('requires roll-forward when new-format data was written', () => {
    const result = evaluateDecision({ newFormatDataWritten: true });
    expect(result.requiredAction).toBe(ACTION_ROLL_FORWARD);
    expect(result.verdict).toBe('PASS');
    expect(result.reasons.join(' ')).toContain('formato nuevo');
  });

  it('fails when roll-forward is requested but rollback is safe', () => {
    const result = evaluateDecision({
      rollbackSafe: true,
      requestedAction: ACTION_ROLL_FORWARD,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('se prefiere rollback [FF]');
  });

  it('fails when rollback is requested but rollback is no longer safe', () => {
    const result = evaluateDecision({
      contractExecuted: true,
      requestedAction: ACTION_ROLLBACK,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('rollback ya no es seguro');
  });

  it('fails on an unknown requested action', () => {
    const result = evaluateDecision({ requestedAction: 'yolo' });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('accion solicitada invalida');
  });

  it('treats rollbackSafe=false as unsafe', () => {
    const result = evaluateDecision({ rollbackSafe: false });
    expect(result.verdict).toBe('PASS');
    expect(result.requiredAction).toBe(ACTION_ROLL_FORWARD);
  });
});

describe('checklist reducido y ruta hotfix (task 1.3b, D3)', () => {
  it('normalizes object, array and nested checklist formats', () => {
    expect(
      normalizeChecklist({ tests: true, security: { checked: true } }).get(
        'tests'
      )
    ).toBe(true);
    expect(
      normalizeChecklist([{ id: 'tests', checked: true }]).get('tests')
    ).toBe(true);
    expect(normalizeChecklist({ tests: 'false' }).get('tests')).toBe(false);
  });

  it('passes with a complete checklist, emergency approval and post-review in time', () => {
    const result = evaluateHotfixChecklist({
      record: validHotfixRecord(),
      today: '2026-12-22',
    });
    expect(result.kind).toBe(HOTFIX_REPORT_KIND);
    expect(result.verdict).toBe('PASS');
    expect(result.route).toBe('cd-stage9-acceptance-verification:hotfix');
    expect(result.checklist.complete).toBe(true);
    expect(result.hotfix.ok).toBe(true);
    expect(result.hotfix.emergencyApprovedBy).toBe('alice');
    expect(result.hotfix.postReviewDue).toBeTruthy();
  });

  it('fails when the hotfix checklist is incomplete (spec scenario)', () => {
    const record = validHotfixRecord({
      checklist: { tests: true, 'security-scan': true },
    });
    const result = evaluateHotfixChecklist({
      record,
      today: '2026-12-22',
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('roll-forward-decision');
  });

  it('fails when a checklist item is unchecked or the checklist is missing', () => {
    const unchecked = evaluateHotfixChecklist({
      record: validHotfixRecord({
        checklist: {
          tests: true,
          'security-scan': true,
          'roll-forward-decision': false,
        },
      }),
      today: '2026-12-22',
    });
    expect(unchecked.verdict).toBe('FAIL');
    expect(unchecked.errors.join(' ')).toContain('sin checked');
    const missing = evaluateHotfixChecklist({
      record: validHotfixRecord({ checklist: null }),
      today: '2026-12-22',
    });
    expect(missing.verdict).toBe('FAIL');
    expect(missing.errors.join(' ')).toContain('checklist reducido');
  });

  it('reuses the Stage 9 hotfix route: emergency approval and post-review', () => {
    const noApproval = evaluateHotfixChecklist({
      record: validHotfixRecord({ emergencyApprovedBy: '' }),
      today: '2026-12-22',
    });
    expect(noApproval.verdict).toBe('FAIL');
    expect(noApproval.errors.join(' ')).toContain('aprobación de emergencia');
    const overdue = evaluateHotfixChecklist({
      record: validHotfixRecord({ deployedAt: '2026-12-01' }),
      today: '2026-12-22',
    });
    expect(overdue.verdict).toBe('FAIL');
    expect(overdue.errors.join(' ')).toContain('post-revisión vencida');
  });

  it('rejects a hotfix when rollback is still safe (decision rule)', () => {
    const result = evaluateHotfixChecklist({
      record: validHotfixRecord({
        contractExecuted: false,
        newFormatDataWritten: false,
        rollbackSafe: true,
      }),
      today: '2026-12-22',
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('se prefiere rollback [FF]');
  });

  it('fails when the hotfix route is not enabled', () => {
    const result = evaluateHotfixChecklist({
      record: { mode: 'normal', hotfix: { checklist: {} } },
      today: '2026-12-22',
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('ruta hotfix no habilitada');
  });
});

describe('modo manual hotfix (task 1.3, D4)', () => {
  it('returns N/A PASS when not triggered by workflow_dispatch', () => {
    const result = evaluateHotfixMode({ triggered: false });
    expect(result.kind).toBe(HOTFIX_REPORT_KIND);
    expect(result.verdict).toBe('PASS');
    expect(result.status).toBe('N/A');
    expect(result.triggered).toBe(false);
  });

  it('validates decision + checklist when triggered', () => {
    const ok = evaluateHotfixMode({
      triggered: true,
      record: validHotfixRecord(),
      today: '2026-12-22',
    });
    expect(ok.verdict).toBe('PASS');
    expect(ok.triggered).toBe(true);
    const bad = evaluateHotfixMode({
      triggered: true,
      record: null,
      today: '2026-12-22',
    });
    expect(bad.verdict).toBe('FAIL');
  });
});

describe('CLI', () => {
  it('policy mode PASS for the default (rollback preferred)', () => {
    const dir = tempDir();
    const out = path.join(dir, 'policy.json');
    const result = runCli(['--mode', 'policy', '--out', out]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.decision).toBe(ACTION_ROLLBACK);
    expect(report.verdict).toBe('PASS');
  });

  it('policy mode FAIL when roll-forward is requested with safe rollback', () => {
    const dir = tempDir();
    const out = path.join(dir, 'policy.json');
    const result = runCli([
      '--mode',
      'policy',
      '--requested-action',
      ACTION_ROLL_FORWARD,
      '--out',
      out,
    ]);
    expect(result.code).toBe(1);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('FAIL');
  });

  it('policy mode reads signals from env', () => {
    const dir = tempDir();
    const out = path.join(dir, 'policy.json');
    const result = runCli(['--mode', 'policy', '--out', out], {
      STAGE10_CONTRACT_EXECUTED: 'true',
    });
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.requiredAction).toBe(ACTION_ROLL_FORWARD);
  });

  it('hotfix mode returns N/A when not triggered', () => {
    const dir = tempDir();
    const out = path.join(dir, 'hotfix.json');
    const result = runCli(['--mode', 'hotfix', '--out', out]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(HOTFIX_REPORT_KIND);
    expect(report.status).toBe('N/A');
  });

  it('hotfix mode passes with a complete record when triggered', () => {
    const dir = tempDir({
      'record.json': validHotfixRecord(),
      'hotfix.json.out': '',
    });
    const out = path.join(dir, 'hotfix.json');
    const result = runCli([
      '--mode',
      'hotfix',
      '--triggered',
      'true',
      '--record',
      path.join(dir, 'record.json'),
      '--today',
      '2026-12-22',
      '--out',
      out,
    ]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('PASS');
    expect(report.triggered).toBe(true);
  });

  it('hotfix mode fails when the checklist is incomplete', () => {
    const dir = tempDir({
      'record.json': validHotfixRecord({
        checklist: { tests: true },
      }),
    });
    const out = path.join(dir, 'hotfix.json');
    const result = runCli([
      '--mode',
      'hotfix',
      '--triggered',
      'true',
      '--record',
      path.join(dir, 'record.json'),
      '--today',
      '2026-12-22',
      '--out',
      out,
    ]);
    expect(result.code).toBe(1);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('FAIL');
    expect(report.errors.join(' ')).toContain('checklist reducido');
  });

  it('hotfix mode builds the record from inline flags and checklist JSON', () => {
    const dir = tempDir();
    const out = path.join(dir, 'hotfix.json');
    const result = runCli(
      [
        '--mode',
        'hotfix',
        '--triggered',
        'true',
        '--approved-by',
        'alice',
        '--deployed-at',
        '2026-12-19',
        '--checklist',
        JSON.stringify({
          tests: true,
          'security-scan': true,
          'roll-forward-decision': true,
        }),
        '--today',
        '2026-12-22',
        '--out',
        out,
      ],
      { STAGE10_CONTRACT_EXECUTED: 'true' }
    );
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('PASS');
  });
});

describe('wiring en deploy.yml (tasks 1.2, 1.3, 1.3b)', () => {
  it('defines the deterministic policy-check job with always() and evidence upload', () => {
    const job = deploy.jobs['cd-stage10-roll-forward-policy-check'];
    expect(job).toBeTruthy();
    expect(job.if).toBe('always()');
    expect(job.permissions).toMatchObject({ contents: 'read' });
    const step = job.steps.find(
      (item) =>
        typeof item.run === 'string' &&
        item.run.includes('stage10-roll-forward-policy.mjs') &&
        item.run.includes('--mode policy')
    );
    expect(step).toBeTruthy();
    const upload = job.steps.find((item) =>
      String(item.uses ?? '').startsWith('actions/upload-artifact@')
    );
    expect(upload?.with?.name).toBe(
      'evidence-stage10-roll-forward-policy-${{ github.run_id }}'
    );
    expect(upload?.with?.['retention-days']).toBe(90);
  });

  it('defines the manual hotfix job (workflow_dispatch) that is N/A otherwise', () => {
    const job = deploy.jobs['cd-stage10-roll-forward-hotfix'];
    expect(job).toBeTruthy();
    expect(String(job.name)).not.toContain('placeholder');
    expect(job.if).toBe('always()');
    const step = job.steps.find(
      (item) =>
        typeof item.run === 'string' &&
        item.run.includes('stage10-roll-forward-policy.mjs') &&
        item.run.includes('--mode hotfix')
    );
    expect(step).toBeTruthy();
    expect(step.env.STAGE10_HOTFIX_FORWARD).toContain(
      'github.event.inputs.hotfix_forward'
    );
    const upload = job.steps.find((item) =>
      String(item.uses ?? '').startsWith('actions/upload-artifact@')
    );
    expect(upload?.with?.name).toBe(
      'evidence-stage10-roll-forward-hotfix-${{ github.run_id }}'
    );
    expect(upload?.with?.['retention-days']).toBe(90);
  });

  it('declares the workflow_dispatch inputs for the manual hotfix path', () => {
    const inputs = deploy.on.workflow_dispatch.inputs;
    expect(inputs).toHaveProperty('hotfix_forward');
    expect(inputs).toHaveProperty('hotfix_reason');
    expect(inputs).toHaveProperty('hotfix_approved_by');
    expect(inputs).toHaveProperty('hotfix_checklist');
    expect(inputs).toHaveProperty('hotfix_deployed_at');
  });

  it('declares membership in stage10-deploy-analysis (task 1.2)', () => {
    const aggregator = deploy.jobs['stage10-deploy-analysis'];
    expect(aggregator.needs).toEqual([
      'cd-stage10-canary-analysis-rollback',
      'cd-stage10-roll-forward-hotfix',
      'cd-stage10-roll-forward-policy-check',
    ]);
  });

  it('hotfix job reuses the Stage 9 acceptance verification hotfix route', () => {
    const job = deploy.jobs['cd-stage10-roll-forward-hotfix'];
    const step = job.steps.find(
      (item) =>
        typeof item.run === 'string' &&
        item.run.includes('stage9-acceptance-verification.mjs') &&
        item.run.includes('--hotfix')
    );
    expect(step).toBeTruthy();
    expect(REDUCED_CHECKLIST_ITEMS).toEqual([
      'tests',
      'security-scan',
      'roll-forward-decision',
    ]);
  });
});
