#!/usr/bin/env node

// ============================================================================
// stage9-approval.mjs — gate humano de Stage 9 vía workflow_dispatch
// (change `cd-stage9-approval-workflow-dispatch`).
// ============================================================================
// Sustituye a `environment: production` (no-op en repo privado+Free, donde
// required reviewers no son exigibles). Valida el aprobador contra la
// allowlist registrada en `vars.STAGE9_APPROVER_ALLOWLIST` (lista separada por
// comas, punto y coma o saltos de línea; fail-closed si está vacía o ausente)
// y emite un approval record auditable (`stage9-approval-record`).
//
// Uso:
//   node scripts/ci/stage9-approval.mjs --approver <usuario> \
//     --allowlist "<a,b>" [--change-record <ticket>] [--actor <quien dispara>] \
//     [--repository <repo>] [--run-id <id>] [--ref <ref>] \
//     [--out stage9-approval/approval-record.json]
// Exit 0 PASS, 1 FAIL.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ALLOWLIST_ENV = 'STAGE9_APPROVER_ALLOWLIST';

function normalizeUser(value) {
  return String(value ?? '')
    .trim()
    .replace(/^@/, '')
    .toLowerCase();
}

/**
 * Parsea la allowlist (`vars.STAGE9_APPROVER_ALLOWLIST`) en usuarios
 * normalizados (trim, sin `@`, minúsculas, deduplicados).
 *
 * @param {string|string[]|null|undefined} raw
 * @returns {string[]}
 */
export function parseAllowlist(raw) {
  if (Array.isArray(raw)) raw = raw.join(',');
  if (typeof raw !== 'string') return [];
  return [
    ...new Set(
      raw
        .split(/[,;\n]/)
        .map((entry) => normalizeUser(entry))
        .filter(Boolean)
    ),
  ];
}

/**
 * Evalúa la aprobación humana (fail-closed).
 *
 * @param {object} input
 * @param {string} [input.approver] usuario aprobador (input workflow_dispatch)
 * @param {string} [input.allowlist] `vars.STAGE9_APPROVER_ALLOWLIST`
 * @param {string} [input.changeRecord] change record / ticket (opcional)
 * @param {string} [input.actor] `github.actor`
 * @param {string} [input.repository] `github.repository`
 * @param {string} [input.runId] `github.run_id`
 * @param {string} [input.ref] `github.ref`
 * @param {Date|string} [input.now]
 * @returns {{verdict: 'PASS'|'FAIL', authorized: boolean, errors: string[], record: object}}
 */
export function evaluateApproval({
  approver = '',
  allowlist = '',
  changeRecord = '',
  actor = '',
  repository = '',
  runId = '',
  ref = '',
  now = new Date(),
} = {}) {
  const normalizedApprover = normalizeUser(approver);
  const entries = parseAllowlist(allowlist);
  const errors = [];

  if (!normalizedApprover) errors.push('approver ausente');
  if (entries.length === 0) {
    errors.push(`allowlist ${ALLOWLIST_ENV} vacía o ausente (fail-closed)`);
  }
  const authorized =
    normalizedApprover !== '' && entries.includes(normalizedApprover);
  if (normalizedApprover && entries.length > 0 && !authorized) {
    errors.push(`approver ${normalizedApprover} no está en la allowlist`);
  }

  const verdict = authorized && errors.length === 0 ? 'PASS' : 'FAIL';
  const generatedAt =
    now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  const record = {
    version: 1,
    kind: 'stage9-approval-record',
    verdict,
    status: verdict === 'PASS' ? 'approved' : 'rejected',
    approver: normalizedApprover || null,
    approved: authorized,
    changeRecord: String(changeRecord ?? '').trim() || null,
    actor: String(actor ?? '').trim() || null,
    repository: String(repository ?? '').trim() || null,
    runId: String(runId ?? '').trim() || null,
    ref: String(ref ?? '').trim() || null,
    allowlistSize: entries.length,
    source: 'workflow_dispatch',
    generatedAt,
    errors,
  };
  return { verdict, authorized, errors, record };
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      args[token.slice(2)] = value;
      i += 1;
    } else {
      args[token.slice(2)] = 'true';
    }
  }
  return args;
}

function runCli(argv) {
  const args = parseArgs(argv);
  const result = evaluateApproval({
    approver: args.approver ?? process.env.APPROVER ?? '',
    allowlist: args.allowlist ?? process.env.ALLOWLIST ?? '',
    changeRecord: args['change-record'] ?? process.env.CHANGE_RECORD ?? '',
    actor: args.actor ?? process.env.GITHUB_ACTOR ?? '',
    repository: args.repository ?? process.env.GITHUB_REPOSITORY ?? '',
    runId: args['run-id'] ?? process.env.GITHUB_RUN_ID ?? '',
    ref: args.ref ?? process.env.GITHUB_REF ?? '',
  });

  const outPath = path.resolve(
    args.out || 'stage9-approval/approval-record.json'
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(result.record, null, 2)}\n`);

  if (result.verdict === 'PASS') {
    console.log(
      `✅ Approval PASS: approver=${result.record.approver} change=${result.record.changeRecord ?? 'n/a'} record=${outPath}`
    );
    return 0;
  }
  console.error('❌ Approval FAIL (fail-closed):');
  for (const error of result.errors) console.error(`   ${error}`);
  console.error(`   record=${outPath}`);
  return 1;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
