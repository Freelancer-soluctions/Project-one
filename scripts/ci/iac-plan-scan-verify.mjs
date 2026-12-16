#!/usr/bin/env node

// ============================================================================
// iac-plan-scan-verify.mjs — gate de Stage 6 sobre el scan IaC (change
// `cd-stage6-security-iac-plan-scan`)
// ============================================================================
// El scan real vive en `terraform.yml` (Static: fmt+validate+Checkov HCL; Plan:
// plan + plan-scan). Este gate NO lo reimplementa: verifica, por commit SHA y
// vía Checks API, que AMBOS checks existen y terminaron en `success`.
//
// Fail-closed: si falta un check o falló, el deploy no avanza. Un check aún
// `queued`/`in_progress` NO es un fallo: el CLI sale 2 (pendiente) para que el
// workflow reintente y no bloquee el deploy por una carrera de arranque.
//
// Uso: node scripts/ci/iac-plan-scan-verify.mjs --checks checks.json
//   checks.json = `gh api repos/<owner>/<repo>/commits/<sha>/check-runs`
// Exit: 0 = scan verde, 1 = falló (o input inválido), 2 = pendiente.
// ============================================================================

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Checks que deben existir y pasar para desplegar. */
export const REQUIRED_CHECKS = [
  'Terraform: Static (fmt + validate + Checkov HCL)',
  'Terraform: Plan + plan-scan (staging)',
];

/**
 * Prefijos tolerantes a renombres del sufijo: un cambio de texto en el `name`
 * del job no rompe el gate mientras la familia del check no cambie.
 */
export const REQUIRED_PATTERNS = [
  /^Terraform: Static\b/,
  /^Terraform: Plan \+ plan-scan\b/,
];

/** Paths que activan el scan IaC en `terraform.yml`. */
export const IAC_PATH_PATTERNS = [
  /^infrastructure\//,
  /^\.github\/workflows\/terraform\.yml$/,
  /^\.config\/\.checkov\.yml$/,
];

/** `true` si el commit tocó infraestructura (o si no hay lista: fail-closed). */
export function commitTouchesIac(changedFiles) {
  if (!Array.isArray(changedFiles)) return true;
  return changedFiles.some((file) =>
    IAC_PATH_PATTERNS.some((pattern) => pattern.test(String(file)))
  );
}

/**
 * ¿El check-run corresponde a un check requerido? Acepta prefijo para tolerar
 * sufijos de matriz (p. ej. ` (staging)`), sin aceptar nombres ajenos.
 */
export function matchesRequired(name, patterns = REQUIRED_PATTERNS) {
  if (typeof name !== 'string') return false;
  return patterns.some((pattern) => pattern.test(name));
}

/**
 * Evalúa el payload de check-runs del commit desplegado.
 *
 * @param {{ checkRuns?: Array<{ name?: string, status?: string, conclusion?: string }>, changedFiles?: string[], required?: string[] }} input
 * @returns {{ ok: boolean, pending?: boolean, skipped?: boolean, reason?: string, missing: string[], failed: string[] }}
 */
export function evaluateIacPlanScan({
  checkRuns = [],
  changedFiles,
  required = REQUIRED_CHECKS,
}) {
  // Sin cambios de IaC no existe scan que exigir (fail-open solo aquí).
  if (!commitTouchesIac(changedFiles)) {
    return {
      ok: true,
      skipped: true,
      reason: 'no-iac-change',
      missing: [],
      failed: [],
    };
  }

  const runs = Array.isArray(checkRuns) ? checkRuns : [];
  const missing = [];
  const failed = [];
  let pending = false;

  for (const [index, name] of required.entries()) {
    const pattern =
      REQUIRED_PATTERNS[index] ??
      new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
    const candidates = runs
      .filter((candidate) => matchesRequired(candidate?.name, [pattern]))
      .sort((a, b) => {
        const ta = Date.parse(a?.started_at ?? a?.created_at ?? '') || 0;
        const tb = Date.parse(b?.started_at ?? b?.created_at ?? '') || 0;
        return tb - ta;
      });
    const run = candidates[0];
    if (!run) {
      // Un check que todavía no aparece también es "pendiente": en un push,
      // `terraform.yml` y `deploy.yml` arrancan a la vez.
      missing.push(name);
      pending = true;
      continue;
    }
    if (run.status !== 'completed') {
      pending = true;
      continue;
    }
    if (run.conclusion !== 'success') {
      failed.push(`${name}: ${run.status}/${run.conclusion ?? 'unknown'}`);
    }
  }

  return {
    ok: missing.length === 0 && failed.length === 0 && !pending,
    pending: pending && failed.length === 0,
    missing,
    failed,
  };
}

/** Extrae `check_runs` del payload de la API (o acepta un array directo). */
export function normalizeCheckRuns(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.check_runs)) return payload.check_runs;
  throw new Error('payload sin check_runs');
}

function main() {
  const index = process.argv.indexOf('--checks');
  if (index < 0) {
    console.error('::error::falta --checks <file>');
    process.exit(1);
  }
  try {
    const payload = JSON.parse(readFileSync(process.argv[index + 1], 'utf8'));
    const filesIndex = process.argv.indexOf('--changed-files');
    const changedFiles =
      filesIndex >= 0
        ? JSON.parse(readFileSync(process.argv[filesIndex + 1], 'utf8'))
        : undefined;
    const result = evaluateIacPlanScan({
      checkRuns: normalizeCheckRuns(payload),
      changedFiles,
    });
    if (result.skipped) {
      console.log(
        `::notice::sin cambios de IaC en el commit (${result.reason}): gate sin check que exigir`
      );
      process.exit(0);
    }
    if (result.pending) {
      console.log(
        `::notice::checks IaC aún pendientes: ${[...result.missing].join('; ') || 'en curso'}`
      );
      process.exit(2);
    }
    if (!result.ok) {
      for (const name of result.missing) {
        console.error(`::error::falta el check IaC "${name}" para este commit`);
      }
      for (const name of result.failed) {
        console.error(`::error::check IaC no verde: ${name}`);
      }
      process.exit(1);
    }
    console.log('✅ IaC plan scan verde para el commit desplegado');
  } catch (error) {
    console.error(`::error::iac-plan-scan-verify: ${error.message}`);
    process.exit(1);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
