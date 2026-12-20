#!/usr/bin/env node

// ============================================================================
// iac-apply-prod.mjs — IaC apply de produccion Stage 10
// (change `cd-stage10-iac-apply`).
// ============================================================================
// Reglas:
//   1. Deteccion de cambio (D1): si el plan no tiene cambios → N/A (exit 0),
//      no se aplica nada. El agregador cuenta success.
//   2. Plan guardado (D2): `terraform plan -out=plan.tfplan` y
//      `terraform show plan.tfplan` (evidencia legible + JSON) antes de apply.
//   3. Apply SOLO del plan guardado (D3): `terraform apply plan.tfplan`; nunca
//      re-plan en apply. Sin plan guardado → FAIL (fail-closed).
//   4. Gate destroy/replace (D4): si el plan contiene delete/replace, el job
//      se PAUSA (exit 3) y exige confirmacion explicita (`workflow_dispatch:`
//      o `environment:`); no auto-aplica.
//   5. Semantica N/A (D5): no-change → verdict N/A, exit 0.
//   6. Credenciales separadas (D6): plan usa rol read-only; apply usa rol de
//      mutacion solo tras el gate Stage 9 (preconditions PASS). Asumir el rol
//      apply sin el gate → FAIL (fail-closed).
//
// Subcomandos:
//   node scripts/ci/iac-apply-prod.mjs detect-change --plan-json <file>
//     [--out <report>] [--now <iso>]
//   node scripts/ci/iac-apply-prod.mjs destroy-gate --plan-json <file>
//     [--confirmation workflow_dispatch:<actor>:<motivo>|environment:<env>:<reviewer>]
//     [--out <report>] [--now <iso>]
//   node scripts/ci/iac-apply-prod.mjs apply-saved --plan-file <plan.tfplan>
//     --dir infrastructure/envs/prod [--dry-run] [--out <report>] [--now <iso>]
//   node scripts/ci/iac-apply-prod.mjs plan-out --dir infrastructure/envs/prod
//     [--out-file plan.tfplan] [--dry-run] [--out <report>] [--now <iso>]
//   node scripts/ci/iac-apply-prod.mjs show --plan-file <plan.tfplan>
//     --out-file <show.txt> [--json-out <plan.json>] [--out <report>]
//   node scripts/ci/iac-apply-prod.mjs gate --preconditions <report.json>
//     --plan-json <plan.json> [--plan-file <plan.tfplan>]
//     [--plan-role-arn <arn>] [--apply-role-arn <arn>] [--role plan|apply]
//     [--confirmation <ref>] [--out <report>] [--github-output] [--now <iso>]
// Exit: 0 PASS / N/A; 1 FAIL; 2 error de uso; 3 PAUSED (destroy/replace sin
// confirmacion explicita).
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const REPORT_KIND = 'cd-stage10-iac-apply';
export const PRECONDITIONS_KIND = 'cd-stage10-deploy-preconditions';
export const DEFAULT_PLAN_FILE = 'plan.tfplan';
export const DEFAULT_TF_DIR = 'infrastructure/envs/prod';
export const CONFIRMATION_SOURCES = ['workflow_dispatch', 'environment'];
export const CHANGE_ACTIONS = ['create', 'update', 'delete', 'replace'];

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function nowIso(now) {
  return now instanceof Date ? now.toISOString() : new Date(now).toISOString();
}

/** Comandos terraform reproducibles (mise-action provee `terraform`). */
export function buildInitArgs() {
  return ['init', '-input=false', '-no-color'];
}

export function buildPlanArgs({ outFile = DEFAULT_PLAN_FILE } = {}) {
  return [
    'plan',
    '-input=false',
    '-no-color',
    '-lock-timeout=5m',
    `-out=${outFile}`,
  ];
}

export function buildShowArgs({
  planFile = DEFAULT_PLAN_FILE,
  json = false,
} = {}) {
  const args = ['show', '-no-color'];
  if (json) args.push('-json');
  args.push(planFile);
  return args;
}

export function buildApplyArgs({ planFile = DEFAULT_PLAN_FILE } = {}) {
  return [
    'apply',
    '-input=false',
    '-no-color',
    '-lock-timeout=5m',
    '-auto-approve',
    planFile,
  ];
}

/**
 * Valida que el apply consuma SOLO el plan guardado (D3): sin `-target`, sin
 * `-var`, sin `-out`, sin `plan`; exige el archivo guardado como argumento.
 */
export function validateApplyArgs(args = [], planFile = DEFAULT_PLAN_FILE) {
  const errors = [];
  const list = Array.isArray(args) ? args.map(String) : [];
  if (list.length === 0) {
    errors.push('apply sin argumentos (fail-closed)');
    return errors;
  }
  if (list[0] !== 'apply') {
    errors.push(`apply debe iniciar con "apply" (recibido "${list[0]}")`);
  }
  for (const forbidden of [
    '-target',
    '-var',
    '-var-file',
    '-out',
    '-replace',
  ]) {
    if (
      list.some((arg) => arg === forbidden || arg.startsWith(`${forbidden}=`))
    ) {
      errors.push(
        `apply no puede usar ${forbidden} (solo plan guardado, fail-closed)`
      );
    }
  }
  if (list.includes('plan') || list.includes('destroy')) {
    errors.push('apply no puede re-plan ni destroy (solo plan guardado)');
  }
  if (!list.includes(planFile)) {
    errors.push(
      `apply debe consumir el plan guardado "${planFile}" (fail-closed)`
    );
  }
  if (!list.includes('-auto-approve')) {
    errors.push('apply del plan guardado requiere -auto-approve (sin prompt)');
  }
  return errors;
}

/** Ejecuta `terraform <args>` (inyectable en tests). */
export function runTerraform(
  args,
  { exec = execFileSync, cwd = process.cwd(), input = undefined } = {}
) {
  try {
    const stdout = exec('terraform', args, {
      cwd,
      input,
      encoding: 'utf8',
      stdio: 'pipe',
    });
    return {
      ok: true,
      args,
      stdout: String(stdout ?? ''),
      stderr: '',
      error: null,
    };
  } catch (error) {
    return {
      ok: false,
      args,
      stdout: String(error?.stdout ?? ''),
      stderr: String(error?.stderr ?? ''),
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Extrae los cambios con efecto del plan JSON (`terraform show -json`).
 * Ignora `no-op` y `read` (data sources).
 */
export function collectPlanChanges(planJson) {
  const errors = [];
  if (!isPlainObject(planJson)) {
    return {
      changes: [],
      errors: ['plan JSON invalido: se espera un objeto (fail-closed)'],
    };
  }
  const formatVersion = normalizeText(planJson.format_version);
  if (!formatVersion) {
    errors.push('plan JSON sin format_version (fail-closed)');
  } else if (!formatVersion.startsWith('1.')) {
    errors.push(
      `format_version no soportado: "${formatVersion}" (fail-closed)`
    );
  }
  const raw = planJson.resource_changes;
  if (!Array.isArray(raw)) {
    errors.push('plan JSON sin resource_changes (fail-closed)');
    return { changes: [], errors };
  }
  const changes = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    const actions = Array.isArray(item.change?.actions)
      ? item.change.actions.map((a) => String(a))
      : [];
    const effective = actions.filter((a) => a !== 'no-op' && a !== 'read');
    if (effective.length === 0) continue;
    let action = 'update';
    if (actions.includes('delete') && actions.includes('create'))
      action = 'replace';
    else if (actions.includes('delete')) action = 'delete';
    else if (actions.includes('create')) action = 'create';
    else if (actions.includes('update')) action = 'update';
    changes.push({
      address: normalizeText(item.address) || '(sin address)',
      type: normalizeText(item.type) || null,
      action,
      actions,
    });
  }
  return { changes, errors };
}

export function countActions(changes = []) {
  const counts = { create: 0, update: 0, destroy: 0, replace: 0, total: 0 };
  for (const change of Array.isArray(changes) ? changes : []) {
    if (change?.action === 'delete') counts.destroy += 1;
    else if (change?.action === 'replace') counts.replace += 1;
    else if (change?.action === 'create') counts.create += 1;
    else if (change?.action === 'update') counts.update += 1;
  }
  counts.total =
    counts.create + counts.update + counts.destroy + counts.replace;
  return counts;
}

/** D1: detecta cambios de infra; sin cambios → N/A (exit 0). */
export function evaluateChangeDetection(planJson) {
  const { changes, errors } = collectPlanChanges(planJson);
  const counts = countActions(changes);
  if (errors.length > 0) {
    return {
      status: 'FAIL',
      hasChanges: false,
      changes: [],
      counts,
      errors,
    };
  }
  if (changes.length === 0) {
    return {
      status: 'N/A',
      hasChanges: false,
      changes: [],
      counts,
      errors: [],
    };
  }
  return { status: 'CHANGES', hasChanges: true, changes, counts, errors: [] };
}

/**
 * Parseo de confirmacion explicita (D4): prefijo `workflow_dispatch:` o
 * `environment:` seguido de al menos un segmento no vacio.
 */
export function parseConfirmation(value) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) {
    return { ok: false, provided: false, source: null, ref: null, errors: [] };
  }
  const index = raw.indexOf(':');
  if (index <= 0) {
    return {
      ok: false,
      provided: true,
      source: null,
      ref: null,
      errors: [
        `confirmacion invalida "${raw}": debe ser workflow_dispatch:<actor>:<motivo> o environment:<env>:<reviewer>`,
      ],
    };
  }
  const source = raw.slice(0, index).trim();
  const ref = raw.slice(index + 1).trim();
  if (!CONFIRMATION_SOURCES.includes(source) || !ref) {
    return {
      ok: false,
      provided: true,
      source: source || null,
      ref: ref || null,
      errors: [
        `confirmacion invalida "${raw}": fuente "${source}" no permitida o sin referencia (fail-closed)`,
      ],
    };
  }
  return { ok: true, provided: true, source, ref, errors: [] };
}

/**
 * Gate destroy/replace (D4): si el plan contiene destroy o replace, se pausa
 * y exige confirmacion explicita (`workflow_dispatch:`/`environment:`).
 */
export function evaluateDestroyGate({ planJson, changes, confirmation } = {}) {
  const collected = Array.isArray(changes)
    ? { changes, errors: [] }
    : collectPlanChanges(planJson);
  if (collected.errors.length > 0) {
    return {
      status: 'FAIL',
      requiresConfirmation: false,
      confirmed: false,
      destroys: [],
      replaces: [],
      confirmation: null,
      errors: collected.errors,
    };
  }
  const destroys = collected.changes.filter((c) => c.action === 'delete');
  const replaces = collected.changes.filter((c) => c.action === 'replace');
  const requiresConfirmation = destroys.length + replaces.length > 0;
  if (!requiresConfirmation) {
    return {
      status: 'OK',
      requiresConfirmation: false,
      confirmed: false,
      destroys: [],
      replaces: [],
      confirmation: null,
      errors: [],
    };
  }
  const parsed =
    isPlainObject(confirmation) && typeof confirmation.ref === 'string'
      ? parseConfirmation(`${confirmation.source}:${confirmation.ref}`)
      : parseConfirmation(confirmation);
  if (parsed.provided && !parsed.ok) {
    return {
      status: 'FAIL',
      requiresConfirmation: true,
      confirmed: false,
      destroys,
      replaces,
      confirmation: null,
      errors: parsed.errors,
    };
  }
  if (!parsed.ok) {
    return {
      status: 'PAUSED',
      requiresConfirmation: true,
      confirmed: false,
      destroys,
      replaces,
      confirmation: null,
      errors: [],
      reason: `plan con ${destroys.length} destroy y ${replaces.length} replace: requiere confirmacion explicita (workflow_dispatch:<actor>:<motivo> o environment:<env>:<reviewer>)`,
    };
  }
  return {
    status: 'OK',
    requiresConfirmation: true,
    confirmed: true,
    destroys,
    replaces,
    confirmation: { source: parsed.source, ref: parsed.ref },
    errors: [],
  };
}

/** Gate Stage 9: el reporte de preconditions debe ser PASS (D6). */
export function evaluateStage9Gate(report) {
  const errors = [];
  if (!isPlainObject(report)) {
    return {
      ok: false,
      verdict: null,
      kind: null,
      errors: ['reporte de preconditions ausente o invalido (fail-closed)'],
    };
  }
  const verdict = normalizeText(report.verdict || report.status);
  const kind = normalizeText(report.kind) || null;
  if (kind && kind !== PRECONDITIONS_KIND) {
    errors.push(
      `reporte de preconditions con kind inesperado "${kind}" (se espera ${PRECONDITIONS_KIND})`
    );
  }
  if (verdict !== 'PASS') {
    errors.push(
      `record de preconditions Stage 9 no es PASS (verdict "${verdict || '(vacio)'}", fail-closed)`
    );
  }
  return { ok: errors.length === 0, verdict: verdict || null, kind, errors };
}

/**
 * Separacion de credenciales (D6): plan usa rol read-only; apply usa rol de
 * mutacion solo tras el gate Stage 9 PASS.
 */
export function evaluateCredsSeparation({
  planRoleArn,
  applyRoleArn,
  stage9GatePassed,
  roleToAssume = 'plan',
} = {}) {
  const plan = normalizeText(planRoleArn);
  const apply = normalizeText(applyRoleArn);
  const role = normalizeText(roleToAssume).toLowerCase() || 'plan';
  const errors = [];
  if (!['plan', 'apply'].includes(role)) {
    errors.push(`rol a asumir invalido: "${roleToAssume}" (plan|apply)`);
  }
  if (role === 'apply' && stage9GatePassed !== true) {
    errors.push(
      'rol apply asumido sin gate Stage 9 PASS (fail-closed, separacion de credenciales)'
    );
  }
  if (plan && apply && plan === apply) {
    errors.push(
      'plan y apply usan el mismo rol ARN (separacion de credenciales obligatoria)'
    );
  }
  if (role === 'plan' && !plan) {
    errors.push(
      'rol plan (read-only) ausente: STAGE10_PLAN_ROLE_ARN (fail-closed)'
    );
  }
  if (role === 'apply' && !apply) {
    errors.push(
      'rol apply (mutacion) ausente: STAGE10_APPLY_ROLE_ARN (fail-closed)'
    );
  }
  return {
    ok: errors.length === 0,
    role,
    planRoleArn: plan || null,
    applyRoleArn: apply || null,
    stage9GatePassed: stage9GatePassed === true,
    errors,
  };
}

/**
 * Gate completo de IaC apply: preconditions Stage 9 + creds + cambios +
 * destroy gate + plan guardado. Advisory no: bloqueante si hay cambios.
 */
export function evaluateGate({
  preconditions,
  planJson,
  planFile = DEFAULT_PLAN_FILE,
  savedPlanExists,
  planRoleArn,
  applyRoleArn,
  roleToAssume = 'plan',
  confirmation,
  now = new Date(),
} = {}) {
  const generatedAt = nowIso(now);
  const stage9 = evaluateStage9Gate(preconditions);
  const creds = evaluateCredsSeparation({
    planRoleArn,
    applyRoleArn,
    stage9GatePassed: stage9.ok,
    roleToAssume,
  });
  const changeDetection = evaluateChangeDetection(planJson);
  const destroyGate = evaluateDestroyGate({
    planJson,
    changes: changeDetection.changes,
    confirmation,
  });
  const savedExists =
    typeof savedPlanExists === 'boolean'
      ? savedPlanExists
      : Boolean(planFile) && fs.existsSync(path.resolve(planFile));
  const errors = [
    ...stage9.errors,
    ...creds.errors,
    ...changeDetection.errors,
    ...destroyGate.errors,
  ];
  let verdict = 'FAIL';
  let applyAllowed = false;
  if (errors.length > 0) {
    verdict = 'FAIL';
  } else if (changeDetection.status === 'N/A') {
    verdict = 'N/A';
  } else if (destroyGate.status === 'PAUSED') {
    verdict = 'PAUSED';
  } else if (!savedExists) {
    errors.push(
      `plan guardado ausente: "${planFile}" (apply solo consume plan.tfplan, fail-closed)`
    );
    verdict = 'FAIL';
  } else if (destroyGate.status === 'OK') {
    verdict = 'PASS';
    applyAllowed = true;
  }
  return {
    version: 1,
    kind: REPORT_KIND,
    generatedAt,
    verdict,
    status: verdict,
    blocking: verdict === 'PASS' || verdict === 'PAUSED' || verdict === 'FAIL',
    preconditions: stage9,
    creds,
    changeDetection: {
      status: changeDetection.status,
      hasChanges: changeDetection.hasChanges,
      counts: changeDetection.counts,
      changes: changeDetection.changes,
    },
    destroyGate,
    savedPlan: {
      required: changeDetection.hasChanges,
      exists: savedExists,
      path: planFile,
    },
    applyAllowed,
    warnings: [],
    errors,
  };
}

/** Plan guardado: plan -out=plan.tfplan (nunca apply). */
export function runPlanOut({
  dir = DEFAULT_TF_DIR,
  outFile = DEFAULT_PLAN_FILE,
  exec,
  dryRun = false,
  now = new Date(),
} = {}) {
  const errors = [];
  const resolvedDir = path.resolve(dir);
  if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
    errors.push(`directorio terraform ausente: ${dir} (fail-closed)`);
  }
  const initArgs = buildInitArgs();
  const planArgs = buildPlanArgs({ outFile });
  const result = {
    version: 1,
    kind: REPORT_KIND,
    command: 'plan-out',
    generatedAt: nowIso(now),
    verdict: errors.length > 0 ? 'FAIL' : 'PASS',
    dir,
    outFile,
    dryRun: Boolean(dryRun),
    commands: [
      ['terraform', ...initArgs],
      ['terraform', ...planArgs],
    ],
    errors,
  };
  if (errors.length > 0 || dryRun) return result;
  const init = runTerraform(initArgs, { exec, cwd: resolvedDir });
  if (!init.ok) {
    result.commandsRun = [init];
    errors.push(`terraform init fallo: ${init.error || init.stderr}`);
    result.verdict = 'FAIL';
    return result;
  }
  const plan = runTerraform(planArgs, { exec, cwd: resolvedDir });
  result.commandsRun = [init, plan];
  if (!plan.ok) {
    errors.push(`terraform plan -out fallo: ${plan.error || plan.stderr}`);
    result.verdict = 'FAIL';
  }
  return result;
}

/** Evidencia legible (`terraform show -no-color`) + JSON (`-json`). */
export function runShow({
  planFile = DEFAULT_PLAN_FILE,
  outFile,
  jsonOut,
  exec,
  cwd = process.cwd(),
  now = new Date(),
} = {}) {
  const errors = [];
  const resolvedPlan = path.resolve(cwd, planFile);
  if (!fs.existsSync(resolvedPlan)) {
    errors.push(`plan guardado ausente: "${planFile}" (fail-closed)`);
  }
  const result = {
    version: 1,
    kind: REPORT_KIND,
    command: 'show',
    generatedAt: nowIso(now),
    verdict: errors.length > 0 ? 'FAIL' : 'PASS',
    planFile,
    outFile: outFile || null,
    jsonOut: jsonOut || null,
    errors,
  };
  if (errors.length > 0) return result;
  const textArgs = buildShowArgs({ planFile, json: false });
  const text = runTerraform(textArgs, { exec, cwd });
  if (!text.ok) {
    errors.push(`terraform show fallo: ${text.error || text.stderr}`);
    result.verdict = 'FAIL';
    return result;
  }
  if (outFile) {
    fs.mkdirSync(path.dirname(path.resolve(cwd, outFile)), { recursive: true });
    fs.writeFileSync(path.resolve(cwd, outFile), text.stdout);
  }
  result.showText = text.stdout;
  if (jsonOut) {
    const jsonArgs = buildShowArgs({ planFile, json: true });
    const json = runTerraform(jsonArgs, { exec, cwd });
    if (!json.ok) {
      errors.push(`terraform show -json fallo: ${json.error || json.stderr}`);
      result.verdict = 'FAIL';
      return result;
    }
    fs.mkdirSync(path.dirname(path.resolve(cwd, jsonOut)), { recursive: true });
    fs.writeFileSync(path.resolve(cwd, jsonOut), json.stdout);
  }
  return result;
}

/** Apply SOLO del plan guardado (D3). Sin plan → FAIL (fail-closed). */
export function runApplySaved({
  planFile = DEFAULT_PLAN_FILE,
  dir = DEFAULT_TF_DIR,
  exec,
  dryRun = false,
  now = new Date(),
} = {}) {
  const errors = [];
  const args = buildApplyArgs({ planFile });
  errors.push(...validateApplyArgs(args, planFile));
  const resolvedPlan = path.resolve(dir, planFile);
  const exists = fs.existsSync(resolvedPlan);
  if (!exists) {
    errors.push(`plan guardado ausente: "${planFile}" (fail-closed)`);
  }
  const result = {
    version: 1,
    kind: REPORT_KIND,
    operation: 'apply-saved',
    generatedAt: nowIso(now),
    verdict: errors.length > 0 ? 'FAIL' : 'PASS',
    planFile,
    dir,
    dryRun: Boolean(dryRun),
    command: ['terraform', ...args],
    applied: false,
    errors,
  };
  if (errors.length > 0) return result;
  if (dryRun) return result;
  const apply = runTerraform(args, { exec, cwd: path.resolve(dir) });
  result.applied = apply.ok;
  result.output = apply.stdout;
  if (!apply.ok) {
    errors.push(`terraform apply fallo: ${apply.error || apply.stderr}`);
    result.verdict = 'FAIL';
  }
  return result;
}

function parseArgs(argv) {
  const [command = '', ...rest] = argv;
  const args = { command };
  for (let i = 0; i < rest.length; i += 1) {
    const token = rest[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = rest[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      args[key] = value;
      i += 1;
    } else {
      args[key] = 'true';
    }
  }
  return args;
}

function readJson(filePath) {
  if (!filePath)
    return { value: null, error: 'archivo no indicado (fail-closed)' };
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    return { value: null, error: `archivo no encontrado: ${filePath}` };
  }
  try {
    return {
      value: JSON.parse(fs.readFileSync(resolved, 'utf8')),
      error: null,
    };
  } catch (error) {
    return {
      value: null,
      error: `JSON invalido ${filePath}: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

function writeReport(outPath, report) {
  if (!outPath) return;
  const resolved = path.resolve(outPath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, `${JSON.stringify(report, null, 2)}\n`);
}

function writeGithubOutput(report) {
  const target = process.env.GITHUB_OUTPUT;
  if (!target) return;
  const lines = [
    `verdict=${report.verdict ?? report.status ?? ''}`,
    `apply_allowed=${report.applyAllowed === true ? 'true' : 'false'}`,
  ];
  try {
    fs.appendFileSync(target, `${lines.join('\n')}\n`);
  } catch {
    // sin GITHUB_OUTPUT escribible: no afecta el veredicto
  }
}

function reportAndExit(report, { outPath, githubOutput = false } = {}) {
  writeReport(outPath, report);
  if (githubOutput) writeGithubOutput(report);
  const verdict = report.verdict ?? report.status;
  if (verdict === 'FAIL') {
    console.error(`❌ Stage 10 IaC apply FAIL (${report.command || 'gate'}):`);
    for (const error of report.errors || []) console.error(`   ${error}`);
    return 1;
  }
  if (verdict === 'PAUSED') {
    console.error(
      `⏸️  Stage 10 IaC apply PAUSED: ${report.destroyGate?.reason || 'destroy/replace requiere confirmacion explicita'}`
    );
    return 3;
  }
  if (verdict === 'N/A') {
    console.log(
      `⏭️  Stage 10 IaC apply N/A (sin cambios de infra; no apply) → ${outPath || 'stdout'}`
    );
    return 0;
  }
  console.log(
    `✅ Stage 10 IaC apply ${report.command || 'gate'} PASS → ${outPath || 'stdout'}`
  );
  return 0;
}

function runCli(argv) {
  const args = parseArgs(argv);
  const now = args.now || new Date();
  const outPath = args.out || null;
  if (args.command === 'detect-change') {
    const plan = readJson(args['plan-json']);
    if (plan.error) {
      return reportAndExit(
        {
          version: 1,
          kind: REPORT_KIND,
          command: 'detect-change',
          generatedAt: nowIso(now),
          verdict: 'FAIL',
          errors: [plan.error],
        },
        { outPath }
      );
    }
    const detection = evaluateChangeDetection(plan.value);
    const report = {
      version: 1,
      kind: REPORT_KIND,
      command: 'detect-change',
      generatedAt: nowIso(now),
      verdict:
        detection.status === 'FAIL'
          ? 'FAIL'
          : detection.status === 'N/A'
            ? 'N/A'
            : 'PASS',
      ...detection,
    };
    return reportAndExit(report, { outPath });
  }
  if (args.command === 'destroy-gate') {
    const plan = readJson(args['plan-json']);
    if (plan.error) {
      return reportAndExit(
        {
          version: 1,
          kind: REPORT_KIND,
          command: 'destroy-gate',
          generatedAt: nowIso(now),
          verdict: 'FAIL',
          errors: [plan.error],
        },
        { outPath }
      );
    }
    const gate = evaluateDestroyGate({
      planJson: plan.value,
      confirmation: args.confirmation,
    });
    const report = {
      version: 1,
      kind: REPORT_KIND,
      command: 'destroy-gate',
      generatedAt: nowIso(now),
      verdict:
        gate.status === 'FAIL'
          ? 'FAIL'
          : gate.status === 'PAUSED'
            ? 'PAUSED'
            : 'PASS',
      destroyGate: gate,
      errors: gate.errors,
    };
    return reportAndExit(report, { outPath });
  }
  if (args.command === 'apply-saved') {
    const report = {
      ...runApplySaved({
        planFile: args['plan-file'] || DEFAULT_PLAN_FILE,
        dir: args.dir || DEFAULT_TF_DIR,
        dryRun: args['dry-run'] === 'true',
        now,
      }),
    };
    return reportAndExit(report, { outPath });
  }
  if (args.command === 'plan-out') {
    const report = runPlanOut({
      dir: args.dir || DEFAULT_TF_DIR,
      outFile: args['out-file'] || DEFAULT_PLAN_FILE,
      dryRun: args['dry-run'] === 'true',
      now,
    });
    return reportAndExit(report, { outPath });
  }
  if (args.command === 'show') {
    const report = runShow({
      planFile: args['plan-file'] || DEFAULT_PLAN_FILE,
      outFile: args['out-file'] || null,
      jsonOut: args['json-out'] || null,
      now,
    });
    return reportAndExit(report, { outPath });
  }
  if (args.command === 'gate') {
    const preconditionsRead = readJson(
      args.preconditions || process.env.STAGE10_PRECONDITIONS_REPORT
    );
    const planRead = readJson(
      args['plan-json'] || process.env.STAGE10_IAC_PLAN_JSON
    );
    const inputErrors = [];
    if (preconditionsRead.error) inputErrors.push(preconditionsRead.error);
    if (planRead.error) inputErrors.push(planRead.error);
    const report = evaluateGate({
      preconditions: preconditionsRead.value,
      planJson: planRead.value,
      planFile: args['plan-file'] || DEFAULT_PLAN_FILE,
      savedPlanExists:
        args['saved-plan-exists'] !== undefined
          ? args['saved-plan-exists'] === 'true'
          : undefined,
      planRoleArn:
        args['plan-role-arn'] ?? process.env.STAGE10_PLAN_ROLE_ARN ?? '',
      applyRoleArn:
        args['apply-role-arn'] ?? process.env.STAGE10_APPLY_ROLE_ARN ?? '',
      roleToAssume: args.role || 'plan',
      confirmation:
        args.confirmation ?? process.env.STAGE10_IAC_DESTROY_CONFIRMATION ?? '',
      now,
    });
    if (inputErrors.length > 0) {
      report.errors = [...inputErrors, ...report.errors];
      report.verdict = 'FAIL';
      report.status = 'FAIL';
      report.applyAllowed = false;
    }
    report.command = 'gate';
    return reportAndExit(report, {
      outPath,
      githubOutput: args['github-output'] === 'true',
    });
  }
  console.error(
    'Uso: node scripts/ci/iac-apply-prod.mjs <detect-change|destroy-gate|apply-saved|plan-out|show|gate> [opciones]'
  );
  return 2;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
