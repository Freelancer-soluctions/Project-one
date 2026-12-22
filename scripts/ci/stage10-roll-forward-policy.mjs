#!/usr/bin/env node

// ============================================================================
// stage10-roll-forward-policy.mjs — Regla de decision roll-forward /
// hotfix-forward [F1] Stage 10 (change `cd-stage10-roll-forward-hotfix`).
// ============================================================================
// Reglas:
//   1. Roll-forward / hotfix-forward [F1] se usa SOLO cuando el rollback ya no
//      es seguro: se ejecuto CONTRACT o hay datos escritos en formato nuevo
//      (D1).
//   2. En caso contrario se prefiere rollback [FF] (D2).
//   3. El hotfix-forward pasa por el mismo pipeline con el checklist reducido
//      de Stage 9 (`cd-stage9-acceptance-verification` ruta hotfix): aprobacion
//      de emergencia nombrada + post-revision <= 5 dias habiles (D3).
//   4. Enforcement determinista (D4): job `cd-stage10-roll-forward-policy-check`
//      (modo `policy`) aplica la regla y emite PASS/FAIL bloqueante. La
//      ejecucion del hotfix es manual via workflow_dispatch (modo `hotfix`).
//
// Uso:
//   node scripts/ci/stage10-roll-forward-policy.mjs --mode policy \
//     [--rollback-safe true|false] [--contract-executed true|false] \
//     [--new-format-data-written true|false] \
//     [--requested-action rollback|roll-forward|hotfix-forward] \
//     [--out stage10-reports/roll-forward-policy.json]
//   node scripts/ci/stage10-roll-forward-policy.mjs --mode hotfix \
//     [--triggered true|false] [--record <hotfix-record.json>] \
//     [--reason <texto>] [--approved-by <nombre>] [--deployed-at <iso>] \
//     [--checklist <json|archivo>] [--rollback-safe ...] \
//     [--contract-executed ...] [--new-format-data-written ...] \
//     [--post-review-completed-at <iso>] [--deploy-date <YYYY-MM-DD>] \
//     [--today <YYYY-MM-DD>] [--out stage10-reports/roll-forward-hotfix.json]
// Exit 0 PASS / N/A, 1 FAIL, 2 error de uso/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateHotfix } from './stage9-acceptance-verification.mjs';

export const REPORT_KIND = 'stage10-roll-forward-policy';
export const HOTFIX_REPORT_KIND = 'stage10-roll-forward-hotfix';
export const ACTION_ROLLBACK = 'rollback';
export const ACTION_ROLL_FORWARD = 'roll-forward';
export const ACTION_HOTFIX_FORWARD = 'hotfix-forward';
export const ALLOWED_ACTIONS = [
  ACTION_ROLLBACK,
  ACTION_ROLL_FORWARD,
  ACTION_HOTFIX_FORWARD,
];
export const REDUCED_CHECKLIST_ITEMS = [
  'tests',
  'security-scan',
  'roll-forward-decision',
];

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function toBool(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  const text = normalizeText(value).toLowerCase();
  if (text === 'true') return true;
  if (text === 'false') return false;
  return fallback;
}

/**
 * Regla de decision (D1, D2). Devuelve la accion requerida y si la accion
 * solicitada cumple la regla. Fail-closed ante acciones invalidas.
 */
export function evaluateDecision({
  requestedAction = '',
  rollbackSafe = true,
  contractExecuted = false,
  newFormatDataWritten = false,
} = {}) {
  const safe = toBool(rollbackSafe, true);
  const contract = toBool(contractExecuted, false);
  const newFormat = toBool(newFormatDataWritten, false);
  const reasons = [];
  if (contract) reasons.push('CONTRACT ejecutado');
  if (newFormat) reasons.push('datos escritos en formato nuevo');
  if (!safe) reasons.push('rollback marcado como no seguro');
  const rollbackUnsafe = !safe || contract || newFormat;
  const requiredAction = rollbackUnsafe ? ACTION_ROLL_FORWARD : ACTION_ROLLBACK;
  const requested =
    normalizeText(requestedAction).toLowerCase() || requiredAction;
  const errors = [];
  if (!ALLOWED_ACTIONS.includes(requested)) {
    errors.push(
      `accion solicitada invalida: "${requested}" (se espera ${ALLOWED_ACTIONS.join(' | ')}, fail-closed)`
    );
  } else if (requiredAction === ACTION_ROLLBACK) {
    if (requested !== ACTION_ROLLBACK) {
      errors.push(
        `regla violada: el rollback es seguro; se prefiere rollback [FF] y se solicito ${requested} [F1] (D2)`
      );
    }
  } else {
    if (requested === ACTION_ROLLBACK) {
      errors.push(
        `regla violada: el rollback ya no es seguro (${reasons.join(', ')}); se requiere roll-forward/hotfix-forward [F1] (D1)`
      );
    }
  }
  const verdict = errors.length === 0 ? 'PASS' : 'FAIL';
  return {
    version: 1,
    kind: REPORT_KIND,
    verdict,
    status: verdict,
    decision: requiredAction,
    requiredAction,
    requestedAction: requested,
    rollbackUnsafe,
    signals: {
      rollbackSafe: safe,
      contractExecuted: contract,
      newFormatDataWritten: newFormat,
    },
    reasons,
    errors,
    warnings: [],
  };
}

/** Normaliza el checklist reducido a Map id -> checked. */
export function normalizeChecklist(checklist = null) {
  const result = new Map();
  if (Array.isArray(checklist)) {
    for (const item of checklist) {
      if (!isPlainObject(item)) continue;
      const id = normalizeText(item.id ?? item.name);
      if (id) result.set(id, item.checked === true);
    }
  } else if (isPlainObject(checklist)) {
    for (const [key, value] of Object.entries(checklist)) {
      const id = normalizeText(key);
      if (!id) continue;
      if (isPlainObject(value)) result.set(id, value.checked === true);
      else result.set(id, toBool(value, false));
    }
  }
  return result;
}

/**
 * Ruta hotfix (D3): mismo pipeline + checklist reducido de Stage 9
 * (`cd-stage9-acceptance-verification` ruta hotfix: aprobacion de emergencia
 * nombrada y post-revision <= 5 dias habiles, o waiver time-boxed vigente).
 */
export function evaluateHotfixChecklist({
  record = null,
  today = undefined,
  postReviewBusinessDays = undefined,
  postReviewCompletedAt = undefined,
  postReviewWaiverDeadline = undefined,
  deployDate = undefined,
} = {}) {
  const errors = [];
  const warnings = [];
  const source = isPlainObject(record) ? record : {};
  const hotfixRaw = isPlainObject(source.hotfix) ? source.hotfix : {};
  const enabled =
    hotfixRaw.enabled === true ||
    source.hotfix === true ||
    normalizeText(source.mode).toLowerCase() === 'hotfix';
  if (!enabled) {
    errors.push(
      'ruta hotfix no habilitada: hotfix.enabled o mode=hotfix requerido (fail-closed)'
    );
  }
  const checklistSource = hotfixRaw.checklist ?? source.checklist ?? null;
  const checklist = normalizeChecklist(checklistSource);
  if (!checklistSource) {
    errors.push(
      'checklist reducido de Stage 9 ausente para la ruta hotfix (fail-closed)'
    );
  }
  for (const required of REDUCED_CHECKLIST_ITEMS) {
    if (!checklist.has(required)) {
      errors.push(`checklist reducido incompleto: falta ${required}`);
    } else if (!checklist.get(required)) {
      errors.push(`checklist reducido: item ${required} sin checked: true`);
    }
  }
  const decision = evaluateDecision({
    requestedAction: ACTION_HOTFIX_FORWARD,
    rollbackSafe: hotfixRaw.rollbackSafe ?? source.rollbackSafe ?? true,
    contractExecuted:
      hotfixRaw.contractExecuted ?? source.contractExecuted ?? false,
    newFormatDataWritten:
      hotfixRaw.newFormatDataWritten ?? source.newFormatDataWritten ?? false,
  });
  errors.push(...decision.errors);
  const stage9 = evaluateHotfix(
    {
      ...source,
      hotfix: { ...hotfixRaw, enabled: true },
      mode: 'hotfix',
    },
    {
      hotfix: true,
      today,
      postReviewBusinessDays,
      postReviewCompletedAt,
      postReviewWaiverDeadline,
      deployDate,
    }
  );
  errors.push(...stage9.errors);
  const verdict = errors.length === 0 ? 'PASS' : 'FAIL';
  return {
    version: 1,
    kind: HOTFIX_REPORT_KIND,
    verdict,
    status: verdict,
    route: 'cd-stage9-acceptance-verification:hotfix',
    decision,
    checklist: {
      required: REDUCED_CHECKLIST_ITEMS,
      items: [...checklist.entries()].map(([id, checked]) => ({
        id,
        checked,
      })),
      complete: REDUCED_CHECKLIST_ITEMS.every(
        (id) => checklist.get(id) === true
      ),
    },
    hotfix: stage9,
    errors,
    warnings,
  };
}

/**
 * Modo manual (D4): sin dispatch devuelve N/A (exit 0); con dispatch aplica la
 * regla de decision + checklist reducido (PASS/FAIL).
 */
export function evaluateHotfixMode({
  triggered = false,
  record = null,
  today = undefined,
  postReviewBusinessDays = undefined,
  postReviewCompletedAt = undefined,
  postReviewWaiverDeadline = undefined,
  deployDate = undefined,
} = {}) {
  if (!toBool(triggered, false)) {
    return {
      version: 1,
      kind: HOTFIX_REPORT_KIND,
      verdict: 'PASS',
      status: 'N/A',
      triggered: false,
      route: 'cd-stage9-acceptance-verification:hotfix',
      errors: [],
      warnings: [
        'roll-forward/hotfix-forward no solicitado (workflow_dispatch manual): N/A',
      ],
    };
  }
  const result = evaluateHotfixChecklist({
    record,
    today,
    postReviewBusinessDays,
    postReviewCompletedAt,
    postReviewWaiverDeadline,
    deployDate,
  });
  return { ...result, triggered: true };
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      args[key] = value;
      i += 1;
    } else {
      args[key] = 'true';
    }
  }
  return args;
}

function pick(args, argKey, envNames = [], fallback = '') {
  if (args[argKey] !== undefined) return args[argKey];
  for (const name of envNames) {
    if (process.env[name] !== undefined) return process.env[name];
  }
  return fallback;
}

function parseJsonValue(value, label) {
  if (value === undefined || value === null || value === '') {
    return { value: null, error: null };
  }
  if (typeof value === 'object') return { value, error: null };
  const raw = String(value).trim();
  if (!raw) return { value: null, error: null };
  if (raw.startsWith('{') || raw.startsWith('[')) {
    try {
      return { value: JSON.parse(raw), error: null };
    } catch (error) {
      return {
        value: null,
        error: `${label} no es JSON valido: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }
  if (fs.existsSync(path.resolve(raw))) {
    try {
      return {
        value: JSON.parse(fs.readFileSync(path.resolve(raw), 'utf8')),
        error: null,
      };
    } catch (error) {
      return {
        value: null,
        error: `${label} invalido (${raw}): ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }
  return { value: null, error: `${label} no encontrado: ${raw}` };
}

function writeReport(outPath, report) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
}

function runCli(argv) {
  const args = parseArgs(argv);
  const mode = args.mode || 'policy';
  if (mode === 'policy') {
    const outPath = path.resolve(
      args.out || 'stage10-reports/roll-forward-policy.json'
    );
    const report = evaluateDecision({
      requestedAction: pick(args, 'requested-action', [
        'STAGE10_REQUESTED_ACTION',
      ]),
      rollbackSafe: pick(
        args,
        'rollback-safe',
        ['STAGE10_ROLLBACK_SAFE'],
        'true'
      ),
      contractExecuted: pick(
        args,
        'contract-executed',
        ['STAGE10_CONTRACT_EXECUTED'],
        'false'
      ),
      newFormatDataWritten: pick(
        args,
        'new-format-data-written',
        ['STAGE10_NEW_FORMAT_DATA_WRITTEN'],
        'false'
      ),
    });
    try {
      writeReport(outPath, report);
    } catch (error) {
      console.error(
        `❌ Stage 10 roll-forward policy: no se pudo escribir el reporte: ${error instanceof Error ? error.message : String(error)}`
      );
      return 2;
    }
    if (report.verdict === 'PASS') {
      console.log(
        `✅ Stage 10 roll-forward policy PASS: decision=${report.decision} requested=${report.requestedAction} → ${outPath}`
      );
      return 0;
    }
    console.error('❌ Stage 10 roll-forward policy FAIL:');
    for (const error of report.errors) console.error(`   ${error}`);
    console.error(`   report=${outPath}`);
    return 1;
  }
  if (mode === 'hotfix') {
    const outPath = path.resolve(
      args.out || 'stage10-reports/roll-forward-hotfix.json'
    );
    const inputErrors = [];
    let record = null;
    const recordPath = args.record ?? process.env.STAGE10_HOTFIX_RECORD ?? '';
    if (normalizeText(recordPath)) {
      const parsed = parseJsonValue(recordPath, 'record hotfix');
      if (parsed.error) inputErrors.push(parsed.error);
      else record = parsed.value;
    }
    const checklistValue =
      args.checklist ?? process.env.STAGE10_HOTFIX_CHECKLIST ?? '';
    const checklistParsed = parseJsonValue(checklistValue, 'checklist');
    if (checklistParsed.error) inputErrors.push(checklistParsed.error);
    if (!record && checklistParsed.value) {
      record = {
        mode: 'hotfix',
        hotfix: {
          enabled: true,
          reason: pick(args, 'reason', ['STAGE10_HOTFIX_REASON']),
          emergencyApprovedBy: pick(args, 'approved-by', [
            'STAGE10_HOTFIX_APPROVED_BY',
          ]),
          deployedAt: pick(args, 'deployed-at', ['STAGE10_HOTFIX_DEPLOYED_AT']),
          checklist: checklistParsed.value,
          rollbackSafe: pick(
            args,
            'rollback-safe',
            ['STAGE10_ROLLBACK_SAFE'],
            'true'
          ),
          contractExecuted: pick(
            args,
            'contract-executed',
            ['STAGE10_CONTRACT_EXECUTED'],
            'false'
          ),
          newFormatDataWritten: pick(
            args,
            'new-format-data-written',
            ['STAGE10_NEW_FORMAT_DATA_WRITTEN'],
            'false'
          ),
        },
      };
    }
    const report = evaluateHotfixMode({
      triggered: pick(args, 'triggered', ['STAGE10_HOTFIX_FORWARD'], 'false'),
      record,
      today: args.today || process.env.STAGE10_TODAY || undefined,
      postReviewBusinessDays:
        args['post-review-business-days'] ||
        process.env.STAGE10_POST_REVIEW_BUSINESS_DAYS ||
        undefined,
      postReviewCompletedAt:
        args['post-review-completed-at'] ||
        process.env.STAGE10_POST_REVIEW_COMPLETED_AT ||
        undefined,
      postReviewWaiverDeadline:
        args['post-review-waiver-deadline'] ||
        process.env.STAGE10_POST_REVIEW_WAIVER_DEADLINE ||
        undefined,
      deployDate:
        args['deploy-date'] ||
        process.env.STAGE10_HOTFIX_DEPLOYED_AT ||
        undefined,
    });
    if (inputErrors.length > 0) {
      report.errors = [...inputErrors, ...(report.errors ?? [])];
      report.verdict = 'FAIL';
      report.status = 'FAIL';
    }
    try {
      writeReport(outPath, report);
    } catch (error) {
      console.error(
        `❌ Stage 10 roll-forward hotfix: no se pudo escribir el reporte: ${error instanceof Error ? error.message : String(error)}`
      );
      return 2;
    }
    if (report.verdict === 'PASS') {
      console.log(
        `✅ Stage 10 roll-forward hotfix ${report.status}: trigger=${report.triggered ? 'workflow_dispatch' : 'manual-only (N/A)'} → ${outPath}`
      );
      return 0;
    }
    console.error('❌ Stage 10 roll-forward hotfix FAIL:');
    for (const error of report.errors) console.error(`   ${error}`);
    console.error(`   report=${outPath}`);
    return 1;
  }
  console.error(
    `❌ Stage 10 roll-forward policy: modo invalido "${mode}" (policy|hotfix)`
  );
  return 2;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
