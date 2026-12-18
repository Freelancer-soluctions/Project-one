#!/usr/bin/env node

// ============================================================================
// stage7-visual-preconditions.mjs — precondición de datos deterministas de la
// regresión visual de Stage 7 (change `ci-stage7-visual-regression`).
// ============================================================================
// Comprueba STAGING_URL (distinta de PROD_URL), seed idempotente ejecutado,
// reloj fijo y máscaras de regiones dinámicas. En fase 1 es ADVISORY: escribe
// el reporte JSON y sale con código 0 aunque falte la precondición (el job no
// bloquea el agregador `stage7-quality-complete`).
//
// Uso:
//   node scripts/ci/stage7-visual-preconditions.mjs \
//     --out e2e/visual-reports/stage7/preconditions.json
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FIXED_TIME_ISO,
  MASK_SELECTORS,
  evaluatePreconditions,
} from '../../e2e/visual/stage7-visual-plan.mjs';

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
  const env = process.env;
  const result = evaluatePreconditions({
    stagingUrl: env.STAGING_URL || env.BASE_URL || '',
    prodUrl: env.PROD_URL || '',
    seedOutcome: env.SEED_OUTCOME || 'skipped',
    fixedClock: FIXED_TIME_ISO,
    masks: MASK_SELECTORS,
  });

  const report = {
    version: 1,
    kind: 'stage7-visual-preconditions',
    phase: 'phase1-advisory',
    advisory: true,
    ok: result.ok,
    errors: result.errors,
    checks: result.checks,
  };

  if (args.out) {
    const outPath = path.resolve(args.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  }

  if (result.ok) {
    console.log(
      '✅ Precondición visual determinista OK (seed + reloj fijo + masks)'
    );
  } else {
    console.log(
      `⚠️ Precondición visual ADVISORY (no bloquea en fase 1): ${result.errors.join('; ')}`
    );
  }
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
