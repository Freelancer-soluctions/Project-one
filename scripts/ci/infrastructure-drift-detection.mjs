#!/usr/bin/env node

// ============================================================================
// infrastructure-drift-detection.mjs — drift de Terraform (change
// `cd-stage6-drift-detection`)
// ============================================================================
// Interpreta `terraform plan -refresh-only -detailed-exitcode`:
//
//   0 -> sin drift
//   1 -> error de ejecución
//   2 -> drift detectado (por defecto FALLA; `DRIFT_MODE=alert` solo avisa)
//
// El plan JSON (`terraform show -json`) se resume en recursos fuera de
// Terraform. En un plan `-refresh-only` el drift viaja en `resource_drift[]`
// (y `resource_changes` queda vacío), así que se leen AMBAS listas con
// `change.actions` create/update/delete.
//
// Override: `override_drift=true` (solo maintainers, vía workflow_dispatch)
// deja pasar con registro de auditoría en el step summary.
// ============================================================================

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Acciones que cuentan como drift real. */
const DRIFT_ACTIONS = new Set(['create', 'update', 'delete']);

/**
 * Secciones del plan JSON que describen drift. `resource_drift` es la que
 * llena `terraform plan -refresh-only`; `resource_changes` cubre un plan normal.
 */
const DRIFT_SECTIONS = ['resource_drift', 'resource_changes'];

/**
 * Resume los recursos con drift del plan JSON, sin duplicados por address.
 *
 * @param {unknown} plan `terraform show -json` parseado
 * @returns {{ added: string[], modified: string[], deleted: string[] }}
 */
export function parseResourceChanges(plan) {
  const added = [];
  const modified = [];
  const deleted = [];
  const seen = new Set();

  for (const section of DRIFT_SECTIONS) {
    const changes = Array.isArray(plan?.[section]) ? plan[section] : [];
    for (const change of changes) {
      const actions = Array.isArray(change?.change?.actions)
        ? change.change.actions
        : [];
      // Sin address no se puede atribuir el drift a un recurso: se omite.
      if (!change?.address) continue;
      if (!actions.some((action) => DRIFT_ACTIONS.has(action))) continue;
      const address = String(change.address);
      if (seen.has(address)) continue;
      seen.add(address);
      if (
        actions.includes('create') &&
        !actions.includes('update') &&
        !actions.includes('delete')
      ) {
        added.push(address);
      } else if (actions.includes('delete') && !actions.includes('create')) {
        deleted.push(address);
      } else {
        modified.push(address);
      }
    }
  }

  return { added, modified, deleted };
}

/**
 * Veredicto del drift.
 *
 * @param {{ exitCode: number, driftMode?: string, override?: boolean }} input
 * @returns {{ ok: boolean, status: 'clean'|'error'|'drift'|'override', message: string }}
 */
export function evaluateDrift({
  exitCode,
  driftMode = 'block',
  override = false,
}) {
  if (exitCode === 0) {
    return { ok: true, status: 'clean', message: 'sin drift' };
  }
  if (exitCode === 1) {
    return {
      ok: false,
      status: 'error',
      message: 'terraform plan falló (exit 1)',
    };
  }
  if (exitCode === 2) {
    if (override) {
      return {
        ok: true,
        status: 'override',
        message: 'drift detectado, override de maintainer aplicado (auditado)',
      };
    }
    if (driftMode === 'alert') {
      return {
        ok: true,
        status: 'drift',
        message: 'drift detectado (DRIFT_MODE=alert: solo se avisa)',
      };
    }
    return {
      ok: false,
      status: 'drift',
      message: 'drift detectado: el gate BLOQUEA (DRIFT_MODE=block)',
    };
  }
  return {
    ok: false,
    status: 'error',
    message: `exit code inesperado: ${exitCode}`,
  };
}

/**
 * Reporte completo con recursos afectados.
 *
 * @param {{ exitCode: number, plan?: unknown, driftMode?: string, override?: boolean }} input
 */
export function buildDriftReport({
  exitCode,
  plan,
  driftMode = 'block',
  override = false,
}) {
  const verdict = evaluateDrift({ exitCode, driftMode, override });
  const changes = parseResourceChanges(plan);
  const total =
    changes.added.length + changes.modified.length + changes.deleted.length;
  return {
    passed: verdict.ok,
    ...verdict,
    driftMode,
    override,
    total,
    changes,
  };
}

function main() {
  const args = process.argv.slice(2);
  const get = (name, fallback) => {
    const index = args.indexOf(name);
    return index >= 0 ? args[index + 1] : fallback;
  };
  const exitCode = Number(get('--exit-code', 'NaN'));
  const planPath = get('--plan', '');
  const driftMode = process.env.DRIFT_MODE ?? 'block';
  const override = process.env.OVERRIDE_DRIFT === 'true';

  try {
    if (!Number.isInteger(exitCode))
      throw new Error('falta --exit-code válido');
    const plan = planPath ? JSON.parse(readFileSync(planPath, 'utf8')) : {};
    const report = buildDriftReport({ exitCode, plan, driftMode, override });
    console.log(JSON.stringify(report, null, 2));

    if (report.override) {
      console.log(
        `::warning::drift override por maintainer (commit ${process.env.GITHUB_SHA ?? 'local'}); auditoría requerida`
      );
    }
    process.exit(report.passed ? 0 : 1);
  } catch (error) {
    console.error(`::error::infrastructure-drift-detection: ${error.message}`);
    process.exit(1);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
