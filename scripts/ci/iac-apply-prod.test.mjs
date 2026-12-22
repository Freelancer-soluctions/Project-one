import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_PLAN_FILE,
  PRECONDITIONS_KIND,
  REPORT_KIND,
  buildApplyArgs,
  buildInitArgs,
  buildPlanArgs,
  buildShowArgs,
  collectPlanChanges,
  countActions,
  evaluateChangeDetection,
  evaluateCredsSeparation,
  evaluateDestroyGate,
  evaluateGate,
  evaluateStage9Gate,
  parseConfirmation,
  runApplySaved,
  runPlanOut,
  runShow,
  validateApplyArgs,
} from './iac-apply-prod.mjs';

const CLI = fileURLToPath(new URL('./iac-apply-prod.mjs', import.meta.url));
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const deploy = parse(
  fs.readFileSync(path.join(ROOT, '.github/workflows/deploy.yml'), 'utf8')
);
const NOW = new Date('2026-12-19T12:00:00Z');
const PLAN_ROLE = 'arn:aws:iam::123:role/prod-plan-readonly';
const APPLY_ROLE = 'arn:aws:iam::123:role/prod-apply';

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempDir(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iac-apply-prod-'));
  createdDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    const full = path.join(dir, name);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(
      full,
      typeof content === 'string' ? content : JSON.stringify(content, null, 2)
    );
  }
  return dir;
}

function planJson(resourceChanges = []) {
  return {
    format_version: '1.2',
    terraform_version: '1.9.8',
    resource_changes: resourceChanges,
  };
}

function change(address, actions, type = 'aws_vpc') {
  return { address, type, change: { actions } };
}

function passPreconditions(overrides = {}) {
  return {
    version: 1,
    kind: PRECONDITIONS_KIND,
    verdict: 'PASS',
    status: 'PASS',
    record: { ok: true },
    creds: { ok: true, planRoleArn: PLAN_ROLE, applyRoleArn: APPLY_ROLE },
    errors: [],
    ...overrides,
  };
}

function validGateInputs(overrides = {}) {
  return {
    preconditions: passPreconditions(),
    planJson: planJson([change('aws_ecs_service.api', ['create'])]),
    planFile: DEFAULT_PLAN_FILE,
    savedPlanExists: true,
    planRoleArn: PLAN_ROLE,
    applyRoleArn: APPLY_ROLE,
    roleToAssume: 'plan',
    confirmation: '',
    now: NOW,
    ...overrides,
  };
}

function runCli(args, env = {}) {
  try {
    const stdout = execFileSync(process.execPath, [CLI, ...args], {
      cwd: ROOT,
      stdio: 'pipe',
      env: {
        ...process.env,
        STAGE10_PRECONDITIONS_REPORT: '',
        STAGE10_IAC_PLAN_JSON: '',
        STAGE10_PLAN_ROLE_ARN: '',
        STAGE10_APPLY_ROLE_ARN: '',
        STAGE10_IAC_DESTROY_CONFIRMATION: '',
        GITHUB_OUTPUT: '',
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

describe('comandos terraform (task 1.1, D2, D3)', () => {
  it('builds plan -out, show and apply saved-plan args', () => {
    expect(buildInitArgs()).toEqual(['init', '-input=false', '-no-color']);
    expect(buildPlanArgs({ outFile: 'plan.tfplan' })).toContain(
      '-out=plan.tfplan'
    );
    expect(buildShowArgs({ planFile: 'plan.tfplan' })).toEqual([
      'show',
      '-no-color',
      'plan.tfplan',
    ]);
    expect(buildShowArgs({ planFile: 'plan.tfplan', json: true })).toEqual([
      'show',
      '-no-color',
      '-json',
      'plan.tfplan',
    ]);
    const apply = buildApplyArgs({ planFile: 'plan.tfplan' });
    expect(apply[0]).toBe('apply');
    expect(apply).toContain('plan.tfplan');
    expect(apply).toContain('-auto-approve');
  });

  it('accepts an apply that consumes only the saved plan', () => {
    expect(validateApplyArgs(buildApplyArgs(), 'plan.tfplan')).toEqual([]);
  });

  it('rejects apply without a saved plan or with re-plan/target flags', () => {
    expect(validateApplyArgs(['apply', '-auto-approve']).join(' ')).toContain(
      'plan guardado'
    );
    expect(
      validateApplyArgs([
        'apply',
        '-auto-approve',
        '-target=x',
        'plan.tfplan',
      ]).join(' ')
    ).toContain('-target');
    expect(validateApplyArgs(['plan', '-out=plan.tfplan']).join(' ')).toContain(
      'plan guardado'
    );
  });
});

describe('deteccion de cambios (task 1.1, 2.1, D1)', () => {
  it('classifies create, update, delete, replace and skips no-op/read', () => {
    const { changes, errors } = collectPlanChanges(
      planJson([
        change('a.create', ['create']),
        change('a.update', ['update']),
        change('a.delete', ['delete']),
        change('a.replace', ['delete', 'create']),
        change('a.noop', ['no-op']),
        change('a.read', ['read']),
      ])
    );
    expect(errors).toEqual([]);
    expect(changes.map((c) => [c.address, c.action])).toEqual([
      ['a.create', 'create'],
      ['a.update', 'update'],
      ['a.delete', 'delete'],
      ['a.replace', 'replace'],
    ]);
    expect(countActions(changes)).toEqual({
      create: 1,
      update: 1,
      destroy: 1,
      replace: 1,
      total: 4,
    });
  });

  it('fails closed on an invalid plan JSON', () => {
    expect(collectPlanChanges(null).errors.join(' ')).toContain('invalido');
    expect(
      collectPlanChanges({ format_version: '1.2' }).errors.join(' ')
    ).toContain('resource_changes');
    expect(
      collectPlanChanges({
        format_version: '2.0',
        resource_changes: [],
      }).errors.join(' ')
    ).toContain('format_version');
  });

  it('no-change -> N/A (exit 0 semantics)', () => {
    const detection = evaluateChangeDetection(
      planJson([change('a.noop', ['no-op'])])
    );
    expect(detection.status).toBe('N/A');
    expect(detection.hasChanges).toBe(false);
  });

  it('changes -> CHANGES with counts', () => {
    const detection = evaluateChangeDetection(
      planJson([change('a.create', ['create'])])
    );
    expect(detection.status).toBe('CHANGES');
    expect(detection.hasChanges).toBe(true);
    expect(detection.counts.create).toBe(1);
  });
});

describe('gate destroy/replace (task 1.4, 2.1, D4)', () => {
  it('accepts workflow_dispatch and environment confirmations', () => {
    expect(parseConfirmation('workflow_dispatch:octocat:rds-resize').ok).toBe(
      true
    );
    expect(parseConfirmation('environment:production:reviewer').ok).toBe(true);
  });

  it('rejects a confirmation without an allowed source', () => {
    const parsed = parseConfirmation('octocat:rds-resize');
    expect(parsed.ok).toBe(false);
    expect(parsed.errors.join(' ')).toContain('confirmacion invalida');
    expect(parseConfirmation('local:me:r').ok).toBe(false);
  });

  it('no destroy/replace -> OK without confirmation', () => {
    const gate = evaluateDestroyGate({
      planJson: planJson([change('a.create', ['create'])]),
    });
    expect(gate.status).toBe('OK');
    expect(gate.requiresConfirmation).toBe(false);
  });

  it('destroy without confirmation -> PAUSED', () => {
    const gate = evaluateDestroyGate({
      planJson: planJson([change('a.delete', ['delete'])]),
    });
    expect(gate.status).toBe('PAUSED');
    expect(gate.requiresConfirmation).toBe(true);
    expect(gate.confirmed).toBe(false);
    expect(gate.reason).toContain('requiere confirmacion explicit');
  });

  it('replace without confirmation -> PAUSED', () => {
    const gate = evaluateDestroyGate({
      planJson: planJson([change('a.replace', ['delete', 'create'])]),
    });
    expect(gate.status).toBe('PAUSED');
    expect(gate.replaces).toHaveLength(1);
  });

  it('destroy with explicit confirmation -> OK', () => {
    const gate = evaluateDestroyGate({
      planJson: planJson([change('a.delete', ['delete'])]),
      confirmation: 'workflow_dispatch:octocat:approved-change-123',
    });
    expect(gate.status).toBe('OK');
    expect(gate.confirmed).toBe(true);
    expect(gate.confirmation).toEqual({
      source: 'workflow_dispatch',
      ref: 'octocat:approved-change-123',
    });
  });

  it('invalid confirmation source -> FAIL (fail-closed)', () => {
    const gate = evaluateDestroyGate({
      planJson: planJson([change('a.delete', ['delete'])]),
      confirmation: 'local:me:ok',
    });
    expect(gate.status).toBe('FAIL');
  });
});

describe('precondiciones Stage 9 y credenciales (task 1.1, D6)', () => {
  it('accepts a PASS preconditions report', () => {
    const result = evaluateStage9Gate(passPreconditions());
    expect(result.ok).toBe(true);
  });

  it('rejects non-PASS or missing preconditions (fail-closed)', () => {
    expect(evaluateStage9Gate({ verdict: 'FAIL' }).ok).toBe(false);
    expect(evaluateStage9Gate(null).ok).toBe(false);
    expect(
      evaluateStage9Gate(passPreconditions({ kind: 'otro-kind' })).ok
    ).toBe(false);
  });

  it('rejects applying the mutation role without the Stage 9 gate', () => {
    const creds = evaluateCredsSeparation({
      planRoleArn: PLAN_ROLE,
      applyRoleArn: APPLY_ROLE,
      stage9GatePassed: false,
      roleToAssume: 'apply',
    });
    expect(creds.ok).toBe(false);
    expect(creds.errors.join(' ')).toContain('sin gate Stage 9 PASS');
  });

  it('accepts the apply role after the Stage 9 gate', () => {
    const creds = evaluateCredsSeparation({
      planRoleArn: PLAN_ROLE,
      applyRoleArn: APPLY_ROLE,
      stage9GatePassed: true,
      roleToAssume: 'apply',
    });
    expect(creds.ok).toBe(true);
  });

  it('rejects the same ARN for plan and apply', () => {
    const creds = evaluateCredsSeparation({
      planRoleArn: PLAN_ROLE,
      applyRoleArn: PLAN_ROLE,
      stage9GatePassed: true,
      roleToAssume: 'plan',
    });
    expect(creds.ok).toBe(false);
    expect(creds.errors.join(' ')).toContain('mismo rol ARN');
  });

  it('rejects a missing plan (read-only) role', () => {
    const creds = evaluateCredsSeparation({
      planRoleArn: '',
      applyRoleArn: APPLY_ROLE,
      stage9GatePassed: true,
      roleToAssume: 'plan',
    });
    expect(creds.ok).toBe(false);
    expect(creds.errors.join(' ')).toContain('rol plan');
  });
});

describe('evaluateGate (tasks 1.1-1.4, 2.1)', () => {
  it('no-change -> N/A and no apply allowed', () => {
    const report = evaluateGate(
      validGateInputs({
        planJson: planJson([change('a.noop', ['no-op'])]),
        savedPlanExists: false,
      })
    );
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('N/A');
    expect(report.applyAllowed).toBe(false);
    expect(report.errors).toEqual([]);
  });

  it('changes + PASS preconditions + saved plan -> PASS', () => {
    const report = evaluateGate(validGateInputs());
    expect(report.verdict).toBe('PASS');
    expect(report.applyAllowed).toBe(true);
    expect(report.savedPlan.exists).toBe(true);
    expect(report.creds.ok).toBe(true);
  });

  it('missing saved plan -> FAIL (fail-closed)', () => {
    const report = evaluateGate(validGateInputs({ savedPlanExists: false }));
    expect(report.verdict).toBe('FAIL');
    expect(report.applyAllowed).toBe(false);
    expect(report.errors.join(' ')).toContain('plan guardado ausente');
  });

  it('destroy/replace without confirmation -> PAUSED and no apply', () => {
    const report = evaluateGate(
      validGateInputs({
        planJson: planJson([change('a.delete', ['delete'])]),
      })
    );
    expect(report.verdict).toBe('PAUSED');
    expect(report.applyAllowed).toBe(false);
  });

  it('destroy/replace with explicit confirmation -> PASS', () => {
    const report = evaluateGate(
      validGateInputs({
        planJson: planJson([change('a.replace', ['delete', 'create'])]),
        confirmation: 'environment:production:reviewer-1',
      })
    );
    expect(report.verdict).toBe('PASS');
    expect(report.applyAllowed).toBe(true);
    expect(report.destroyGate.confirmed).toBe(true);
  });

  it('preconditions FAIL -> FAIL even with no changes? (blocking preconditions)', () => {
    const report = evaluateGate(
      validGateInputs({ preconditions: passPreconditions({ verdict: 'FAIL' }) })
    );
    expect(report.verdict).toBe('FAIL');
    expect(report.applyAllowed).toBe(false);
  });
});

describe('apply saved plan y plan/show (tasks 1.1, 1.3, 2.1)', () => {
  it('apply saved -> ok, executes terraform apply with only plan.tfplan', () => {
    const dir = tempDir({ [DEFAULT_PLAN_FILE]: 'binary-plan' });
    const calls = [];
    const exec = (bin, args, options) => {
      calls.push({ bin, args, cwd: options.cwd });
      return 'apply complete';
    };
    const result = runApplySaved({
      dir,
      planFile: DEFAULT_PLAN_FILE,
      exec,
      now: NOW,
    });
    expect(result.verdict).toBe('PASS');
    expect(result.applied).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].bin).toBe('terraform');
    expect(calls[0].args[0]).toBe('apply');
    expect(calls[0].args).toContain(DEFAULT_PLAN_FILE);
    expect(calls[0].args).not.toContain('plan');
    expect(calls[0].cwd).toBe(path.resolve(dir));
  });

  it('missing plan -> FAIL and never calls terraform', () => {
    const dir = tempDir();
    const calls = [];
    const result = runApplySaved({
      dir,
      planFile: DEFAULT_PLAN_FILE,
      exec: () => {
        calls.push(1);
        return '';
      },
      now: NOW,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('plan guardado ausente');
    expect(calls).toEqual([]);
  });

  it('dry-run apply does not call terraform', () => {
    const dir = tempDir({ [DEFAULT_PLAN_FILE]: 'binary-plan' });
    const result = runApplySaved({
      dir,
      planFile: DEFAULT_PLAN_FILE,
      dryRun: true,
      exec: () => {
        throw new Error('no debe ejecutarse');
      },
      now: NOW,
    });
    expect(result.verdict).toBe('PASS');
    expect(result.applied).toBe(false);
  });

  it('apply command failure -> FAIL', () => {
    const dir = tempDir({ [DEFAULT_PLAN_FILE]: 'binary-plan' });
    const result = runApplySaved({
      dir,
      planFile: DEFAULT_PLAN_FILE,
      exec: () => {
        throw new Error('apply boom');
      },
      now: NOW,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('terraform apply fallo');
  });

  it('plan-out: missing directory -> FAIL', () => {
    const result = runPlanOut({
      dir: path.join(tempDir(), 'no-existe'),
      now: NOW,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('directorio terraform ausente');
  });

  it('plan-out: runs init then plan -out (dry-run does not execute)', () => {
    const dir = tempDir();
    const calls = [];
    const result = runPlanOut({
      dir,
      exec: (bin, args) => {
        calls.push(args);
        return '';
      },
      now: NOW,
    });
    expect(result.verdict).toBe('PASS');
    expect(calls[0][0]).toBe('init');
    expect(calls[1][0]).toBe('plan');
    expect(calls[1]).toContain('-out=plan.tfplan');
    const dry = runPlanOut({ dir, dryRun: true, now: NOW });
    expect(dry.verdict).toBe('PASS');
    expect(dry.dryRun).toBe(true);
  });

  it('plan-out: plan failure -> FAIL (fail-closed)', () => {
    const dir = tempDir();
    const result = runPlanOut({
      dir,
      exec: (bin, args) => {
        if (args[0] === 'plan') throw new Error('plan failed');
        return '';
      },
      now: NOW,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('terraform plan -out fallo');
  });

  it('show: writes readable evidence and JSON from the saved plan', () => {
    const dir = tempDir({ [DEFAULT_PLAN_FILE]: 'binary-plan' });
    const calls = [];
    const result = runShow({
      cwd: dir,
      planFile: DEFAULT_PLAN_FILE,
      outFile: 'show.txt',
      jsonOut: 'plan.json',
      exec: (bin, args) => {
        calls.push(args);
        return args.includes('-json')
          ? '{"format_version":"1.2"}'
          : 'Plan: 1 to add';
      },
      now: NOW,
    });
    expect(result.verdict).toBe('PASS');
    expect(fs.readFileSync(path.join(dir, 'show.txt'), 'utf8')).toContain(
      'Plan: 1 to add'
    );
    expect(fs.readFileSync(path.join(dir, 'plan.json'), 'utf8')).toContain(
      'format_version'
    );
    expect(calls).toHaveLength(2);
  });

  it('show: missing plan -> FAIL', () => {
    const result = runShow({
      cwd: tempDir(),
      planFile: DEFAULT_PLAN_FILE,
      exec: () => '',
      now: NOW,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('plan guardado ausente');
  });
});

describe('CLI (tasks 1.1, 1.4, 2.1)', () => {
  it('detect-change no-change exits 0 with verdict N/A', () => {
    const dir = tempDir({
      'plan.json': planJson([change('a.noop', ['no-op'])]),
    });
    const out = path.join(dir, 'report.json');
    const result = runCli([
      'detect-change',
      '--plan-json',
      path.join(dir, 'plan.json'),
      '--out',
      out,
    ]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('N/A');
    expect(report.status).toBe('N/A');
  });

  it('detect-change with changes exits 0 with verdict PASS', () => {
    const dir = tempDir({
      'plan.json': planJson([change('a.create', ['create'])]),
    });
    const out = path.join(dir, 'report.json');
    const result = runCli([
      'detect-change',
      '--plan-json',
      path.join(dir, 'plan.json'),
      '--out',
      out,
    ]);
    expect(result.code).toBe(0);
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).verdict).toBe('PASS');
  });

  it('destroy-gate without confirmation exits 3 (PAUSED)', () => {
    const dir = tempDir({
      'plan.json': planJson([change('a.delete', ['delete'])]),
    });
    const out = path.join(dir, 'report.json');
    const result = runCli([
      'destroy-gate',
      '--plan-json',
      path.join(dir, 'plan.json'),
      '--out',
      out,
    ]);
    expect(result.code).toBe(3);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('PAUSED');
    expect(report.destroyGate.requiresConfirmation).toBe(true);
  });

  it('destroy-gate with workflow_dispatch confirmation exits 0', () => {
    const dir = tempDir({
      'plan.json': planJson([change('a.delete', ['delete'])]),
    });
    const out = path.join(dir, 'report.json');
    const result = runCli([
      'destroy-gate',
      '--plan-json',
      path.join(dir, 'plan.json'),
      '--confirmation',
      'workflow_dispatch:octocat:change-123',
      '--out',
      out,
    ]);
    expect(result.code).toBe(0);
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).verdict).toBe('PASS');
  });

  it('apply-saved missing plan exits 1 (fail-closed)', () => {
    const dir = tempDir();
    const out = path.join(dir, 'report.json');
    const result = runCli([
      'apply-saved',
      '--dir',
      dir,
      '--plan-file',
      DEFAULT_PLAN_FILE,
      '--out',
      out,
    ]);
    expect(result.code).toBe(1);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('FAIL');
    expect(report.errors.join(' ')).toContain('plan guardado ausente');
  });

  it('apply-saved dry-run with saved plan exits 0', () => {
    const dir = tempDir({ [DEFAULT_PLAN_FILE]: 'binary-plan' });
    const out = path.join(dir, 'report.json');
    const result = runCli([
      'apply-saved',
      '--dir',
      dir,
      '--plan-file',
      DEFAULT_PLAN_FILE,
      '--dry-run',
      '--out',
      out,
    ]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('PASS');
    expect(report.command).toEqual([
      'terraform',
      ...buildApplyArgs({ planFile: DEFAULT_PLAN_FILE }),
    ]);
  });

  it('gate PASS exits 0, writes GitHub output with apply_allowed=true', () => {
    const dir = tempDir({
      'plan.json': planJson([change('a.create', ['create'])]),
      [DEFAULT_PLAN_FILE]: 'binary-plan',
      'preconditions.json': passPreconditions(),
    });
    const out = path.join(dir, 'gate.json');
    const githubOutput = path.join(dir, 'github-output.txt');
    const result = runCli(
      [
        'gate',
        '--preconditions',
        path.join(dir, 'preconditions.json'),
        '--plan-json',
        path.join(dir, 'plan.json'),
        '--plan-file',
        path.join(dir, DEFAULT_PLAN_FILE),
        '--plan-role-arn',
        PLAN_ROLE,
        '--apply-role-arn',
        APPLY_ROLE,
        '--out',
        out,
        '--github-output',
      ],
      { GITHUB_OUTPUT: githubOutput }
    );
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('PASS');
    expect(report.applyAllowed).toBe(true);
    const ghOut = fs.readFileSync(githubOutput, 'utf8');
    expect(ghOut).toContain('verdict=PASS');
    expect(ghOut).toContain('apply_allowed=true');
  });

  it('gate with failing preconditions exits 1', () => {
    const dir = tempDir({
      'plan.json': planJson([change('a.create', ['create'])]),
      [DEFAULT_PLAN_FILE]: 'binary-plan',
      'preconditions.json': passPreconditions({ verdict: 'FAIL' }),
    });
    const out = path.join(dir, 'gate.json');
    const result = runCli([
      'gate',
      '--preconditions',
      path.join(dir, 'preconditions.json'),
      '--plan-json',
      path.join(dir, 'plan.json'),
      '--plan-file',
      path.join(dir, DEFAULT_PLAN_FILE),
      '--plan-role-arn',
      PLAN_ROLE,
      '--apply-role-arn',
      APPLY_ROLE,
      '--out',
      out,
    ]);
    expect(result.code).toBe(1);
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).verdict).toBe('FAIL');
  });

  it('gate with destroy plan and no confirmation exits 3 (PAUSED)', () => {
    const dir = tempDir({
      'plan.json': planJson([change('a.delete', ['delete'])]),
      [DEFAULT_PLAN_FILE]: 'binary-plan',
      'preconditions.json': passPreconditions(),
    });
    const out = path.join(dir, 'gate.json');
    const result = runCli([
      'gate',
      '--preconditions',
      path.join(dir, 'preconditions.json'),
      '--plan-json',
      path.join(dir, 'plan.json'),
      '--plan-file',
      path.join(dir, DEFAULT_PLAN_FILE),
      '--plan-role-arn',
      PLAN_ROLE,
      '--apply-role-arn',
      APPLY_ROLE,
      '--out',
      out,
    ]);
    expect(result.code).toBe(3);
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).verdict).toBe('PAUSED');
  });

  it('unknown subcommand exits 2 (usage error)', () => {
    const result = runCli(['nope']);
    expect(result.code).toBe(2);
  });
});

describe('wiring en deploy.yml (task 1.2, 1.3, 1.4)', () => {
  it('defines the real job with needs preconditions and if: success()', () => {
    const job = deploy.jobs['cd-stage10-iac-apply'];
    expect(job).toBeTruthy();
    expect(job.if).toBe('success()');
    expect(job.needs).toEqual(['cd-stage10-deploy-preconditions']);
    expect(job.environment).toBe('production');
    expect(job.permissions).toMatchObject({
      contents: 'read',
      'id-token': 'write',
    });
    const scriptStep = job.steps.find(
      (step) =>
        typeof step.run === 'string' &&
        step.run.includes('scripts/ci/iac-apply-prod.mjs gate')
    );
    expect(scriptStep).toBeTruthy();
    const applyStep = job.steps.find(
      (step) =>
        typeof step.run === 'string' &&
        step.run.includes('scripts/ci/iac-apply-prod.mjs apply-saved')
    );
    expect(applyStep).toBeTruthy();
    expect(applyStep.if).toContain("steps.iac-gate.outputs.verdict == 'PASS'");
    const applyRoleStep = job.steps.find((step) =>
      String(step.uses ?? '').startsWith(
        'aws-actions/configure-aws-credentials@'
      )
        ? step.with?.['role-to-assume']?.includes('STAGE10_APPLY_ROLE_ARN')
        : false
    );
    expect(applyRoleStep?.if).toContain(
      "steps.iac-gate.outputs.verdict == 'PASS'"
    );
    const planRoleStep = job.steps.find((step) =>
      String(step.uses ?? '').startsWith(
        'aws-actions/configure-aws-credentials@'
      )
        ? step.with?.['role-to-assume']?.includes('STAGE10_PLAN_ROLE_ARN')
        : false
    );
    expect(planRoleStep).toBeTruthy();
  });

  it('downloads preconditions and uploads plan.tfplan + show evidence', () => {
    const job = deploy.jobs['cd-stage10-iac-apply'];
    const download = job.steps.find((step) =>
      String(step.uses ?? '').startsWith('actions/download-artifact@')
    );
    expect(download?.with?.name).toBe(
      'evidence-stage10-deploy-preconditions-${{ github.run_id }}'
    );
    const upload = job.steps.find((step) =>
      String(step.uses ?? '').startsWith('actions/upload-artifact@')
    );
    expect(upload?.with?.name).toBe(
      'evidence-stage10-iac-apply-${{ github.run_id }}'
    );
    expect(upload?.with?.['retention-days']).toBe(90);
    const uploadPath = String(upload?.with?.path ?? '');
    expect(uploadPath).toContain('plan.tfplan');
    expect(uploadPath).toContain('plan-show.txt');
  });

  it('is a member of stage10-deploy-iac', () => {
    expect(deploy.jobs['stage10-deploy-iac'].needs).toEqual([
      'cd-stage10-iac-apply',
    ]);
  });

  it('exposes a workflow_dispatch confirm_destroy input for the destroy gate', () => {
    expect(deploy.on.workflow_dispatch.inputs.confirm_destroy).toBeTruthy();
  });
});
