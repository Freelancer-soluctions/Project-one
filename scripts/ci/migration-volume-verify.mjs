#!/usr/bin/env node

// ============================================================================
// migration-volume-verify.mjs — gate de migraciones con volumen
// (change `cd-stage6-migration-volume-verification`)
// ============================================================================
// Mide la fase expand sobre una DB poblada (≈ volumen de producción) y produce
// un reporte fail-closed:
//
//   1. `prisma migrate deploy` cronometrado; falla si > threshold (default 300 s).
//   2. Lock waits: `pg_stat_activity` (wait_event_type='Lock') + bloqueos por
//      `pg_locks`; se resumen (max wait, número de bloqueos) y se guardan en el
//      reporte (sin secretos).
//   3. `prisma migrate diff --exit-code` contra las migraciones (exit 2 = diff
//      no vacío = fallo). Prisma EXIGE `--shadow-database-url` cuando
//      `--from-migrations` apunta a un directorio: sin ella el gate falla con
//      mensaje accionable, nunca con un verde falso (mismo criterio que
//      `scripts/ci/db-contract.mjs`).
//   4. `prisma migrate status`: exit != 0 = fallo.
//   5. Suite de integración del workspace server (`test:integration`): exit != 0 = fallo.
//
// Los comandos de Prisma y npm corren con `cwd` en `apps/server`: ahí viven
// `prisma/schema.prisma` y `prisma/migrations` (desde la raíz no existen).
//
// La lógica vive aquí (testeada en `migration-volume-verify.test.mjs`); el
// workflow solo ejecuta la CLI y sube el reporte JSON.
// ============================================================================

import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const DEFAULT_THRESHOLD_SEC = 300;
export const LOCK_SAMPLE_INTERVAL_MS = 500;
/** Workspace donde viven `prisma/schema.prisma` y `prisma/migrations`. */
export const SERVER_DIR = 'apps/server';

const execFileAsync = promisify(execFile);

/** SQL de captura de lock waits (no bloquea la migración). */
export const LOCK_WAIT_QUERY = `
SELECT
  blocked.pid AS blocked_pid,
  blocking.pid AS blocking_pid,
  EXTRACT(EPOCH FROM (now() - blocked.query_start)) AS wait_seconds
FROM pg_stat_activity AS blocked
JOIN pg_locks AS bl ON bl.pid = blocked.pid AND NOT bl.granted
JOIN pg_locks AS kl
  ON kl.locktype = bl.locktype
 AND kl.database IS NOT DISTINCT FROM bl.database
 AND kl.relation IS NOT DISTINCT FROM bl.relation
 AND kl.page IS NOT DISTINCT FROM bl.page
 AND kl.tuple IS NOT DISTINCT FROM bl.tuple
 AND kl.virtualxid IS NOT DISTINCT FROM bl.virtualxid
 AND kl.transactionid IS NOT DISTINCT FROM bl.transactionid
 AND kl.classid IS NOT DISTINCT FROM bl.classid
 AND kl.objid IS NOT DISTINCT FROM bl.objid
 AND kl.objsubid IS NOT DISTINCT FROM bl.objsubid
 AND kl.granted
JOIN pg_stat_activity AS blocking ON blocking.pid = kl.pid
WHERE blocked.wait_event_type = 'Lock'
ORDER BY wait_seconds DESC;
`.trim();

/**
 * Variante que devuelve UN string JSON: `psql -tA` imprime filas separadas por
 * `|`, así que sin `json_agg` la muestra nunca se puede parsear (bug: lock
 * waits siempre a cero).
 */
export const LOCK_WAIT_JSON_QUERY = `
SELECT COALESCE(json_agg(row_to_json(q)), '[]'::json)::text
FROM (
${LOCK_WAIT_QUERY.replace(/;\s*$/, '')}
) AS q;
`.trim();

/**
 * Evalúa duración contra el threshold. Fail-closed: threshold inválido => falla.
 *
 * @param {{ durationSec: number, thresholdSec: number }} input
 */
export function evaluateDuration({ durationSec, thresholdSec }) {
  const thresholdValid = Number.isFinite(thresholdSec) && thresholdSec > 0;
  const durationValid = Number.isFinite(durationSec) && durationSec >= 0;
  return {
    name: 'duration',
    ok: thresholdValid && durationValid && durationSec <= thresholdSec,
    detail: `migrate deploy ${durationSec}s (máx ${thresholdSec}s)`,
  };
}

/**
 * Resume filas de la query de lock waits.
 * @param {Array<{ blocked_pid?: number, blocking_pid?: number, wait_seconds?: string|number }>} rows
 */
export function summarizeLockWaits(rows = []) {
  const waits = rows
    .map((row) => Number(row.wait_seconds))
    .filter(Number.isFinite);
  return {
    blocks: rows.length,
    maxWaitSeconds: waits.length > 0 ? Math.max(...waits) : 0,
  };
}

/** `migrate diff --exit-code`: 0 = sin diff; 2 = diff (fallo); otro = error. */
export function evaluateSchemaDiff({ exitCode }) {
  return {
    name: 'schema-diff',
    ok: exitCode === 0,
    detail:
      exitCode === 2
        ? 'schema diff no vacío (exit 2)'
        : `migrate diff exit=${exitCode}`,
  };
}

/** `prisma migrate status`: 0 = al día. */
export function evaluateMigrateStatus({ exitCode }) {
  return {
    name: 'migrate-status',
    ok: exitCode === 0,
    detail: `migrate status exit=${exitCode}`,
  };
}

/** Suite representativa post-migrate. */
export function evaluateIntegrationSuite({ exitCode }) {
  return {
    name: 'integration-subset',
    ok: exitCode === 0,
    detail: `integration subset exit=${exitCode}`,
  };
}

/**
 * Reporte final. Cualquier check false => gate falla (exit 1).
 *
 * @param {{ checks: Array<{name: string, ok: boolean, detail?: string}>, lockWaits: {blocks: number, maxWaitSeconds: number}, rows: number, thresholdSec: number }} input
 */
export function buildVolumeReport({
  checks,
  lockWaits = { blocks: 0, maxWaitSeconds: 0 },
  rows = 0,
  thresholdSec = DEFAULT_THRESHOLD_SEC,
}) {
  const failed = checks.filter((check) => !check.ok);
  return {
    passed: failed.length === 0,
    thresholdSec,
    rows,
    lockWaits,
    checks,
    failed: failed.map((check) => `${check.name}: ${check.detail ?? 'falló'}`),
  };
}

/**
 * Muestrea lock waits MIENTRAS corre la migración (no después). El muestreo
 * corre en paralelo con `task`; un error de una muestra se ignora (la DB puede
 * estar en medio de un DDL), pero un error de `task` se propaga.
 *
 * @template T
 * @param {{ task: () => Promise<T> | T, sample: () => Promise<Array<object>>, intervalMs?: number, sleep?: (ms: number) => Promise<void> }} input
 * @returns {Promise<{ result: T, samples: Array<object> }>}
 */
export async function withLockWaitSampling({
  task,
  sample,
  intervalMs = LOCK_SAMPLE_INTERVAL_MS,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  const samples = [];
  let running = true;

  const loop = (async () => {
    while (running) {
      try {
        const rows = await sample();
        if (Array.isArray(rows)) samples.push(...rows);
      } catch {
        // Muestra transitoria fallida: no invalida la medición.
      }
      if (!running) break;
      await sleep(intervalMs);
    }
  })();

  let result;
  try {
    result = await task();
  } finally {
    running = false;
    await loop;
  }
  return { result, samples };
}

/** Pide a psql las filas de lock waits (JSON) antes de que la migración termine. */
export function captureLockWaits({ runSql, query = LOCK_WAIT_JSON_QUERY }) {
  const raw = runSql(query);
  try {
    const parsed = JSON.parse(raw);
    return summarizeLockWaits(Array.isArray(parsed) ? parsed : []);
  } catch {
    throw new Error('captura de lock waits no devolvió JSON válido');
  }
}

function run(command, args, options = {}) {
  return execFileSync(command, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  });
}

/** CLI: mide la migración real y escribe el reporte. */
async function main() {
  const rows = Number(process.env.VOLUME_ROWS ?? 0);
  const thresholdSec = Number(
    process.env.MIGRATION_DURATION_THRESHOLD_SEC ?? DEFAULT_THRESHOLD_SEC
  );
  const reportPath =
    process.env.MIGRATION_VOLUME_REPORT ?? 'migration-volume-report.json';

  const checks = [];
  let lockWaits = { blocks: 0, maxWaitSeconds: 0 };

  // Seed primero (SQL en stdout del generador; aquí se ejecuta con psql).
  try {
    const seedArgs = [
      'scripts/ci/seed-volume-db.mjs',
      '--rows',
      String(rows),
      '--truncate',
    ];
    // Sin `VOLUME_PARENTS` el seed toma los padres de la DB (modo auto).
    if ((process.env.VOLUME_PARENTS ?? '').trim() !== '') {
      seedArgs.push('--parents', process.env.VOLUME_PARENTS);
    }
    const seedSql = run(process.execPath, seedArgs);
    execFileSync(
      'psql',
      [process.env.DATABASE_URL ?? '', '-v', 'ON_ERROR_STOP=1'],
      {
        input: seedSql,
        stdio: ['pipe', 'pipe', 'pipe'],
      }
    );
    checks.push({ name: 'seed', ok: true, detail: `${rows} filas` });
  } catch (error) {
    checks.push({
      name: 'seed',
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    });
  }

  // Muestreo de lock waits en paralelo con la migración (no post-hoc).
  const databaseUrl = process.env.DATABASE_URL ?? '';
  const startedAt = Date.now();
  let migrateExit = 1;

  try {
    const outcome = await withLockWaitSampling({
      task: () => {
        run('npx', ['prisma', 'migrate', 'deploy'], { cwd: SERVER_DIR });
        return 0;
      },
      sample: async () => {
        const { stdout } = await execFileAsync(
          'psql',
          [databaseUrl, '-tAc', LOCK_WAIT_JSON_QUERY],
          { encoding: 'utf8' }
        );
        const parsed = JSON.parse(stdout || '[]');
        return Array.isArray(parsed) ? parsed : [];
      },
    });
    migrateExit = outcome.result;
    lockWaits = summarizeLockWaits(outcome.samples);
  } catch (error) {
    migrateExit = typeof error.status === 'number' ? error.status : 1;
  }
  const durationSec = (Date.now() - startedAt) / 1000;

  checks.push(evaluateDuration({ durationSec, thresholdSec }));
  checks.push({
    name: 'migrate-deploy',
    ok: migrateExit === 0,
    detail: `exit=${migrateExit}`,
  });
  checks.push({
    name: 'lock-waits',
    ok: true,
    detail: JSON.stringify(lockWaits),
  });

  const runExit = (command, args, options) => {
    try {
      run(command, args, options);
      return 0;
    } catch (error) {
      return typeof error.status === 'number' ? error.status : 1;
    }
  };

  // `migrate diff --from-migrations` exige una DB desechable para replayar las
  // migraciones. Sin `SHADOW_DATABASE_URL` el check falla con motivo explícito
  // (fail-closed: nunca verde falso).
  const shadowUrl = (process.env.SHADOW_DATABASE_URL ?? '').trim();
  checks.push(
    shadowUrl === ''
      ? {
          name: 'schema-diff',
          ok: false,
          detail:
            'falta SHADOW_DATABASE_URL (migrate diff --from-migrations exige una DB desechable)',
        }
      : evaluateSchemaDiff({
          exitCode: runExit(
            'npx',
            [
              'prisma',
              'migrate',
              'diff',
              '--from-migrations',
              'prisma/migrations',
              '--to-schema-datamodel',
              'prisma/schema.prisma',
              '--shadow-database-url',
              shadowUrl,
              '--exit-code',
            ],
            { cwd: SERVER_DIR }
          ),
        })
  );
  checks.push(
    evaluateMigrateStatus({
      exitCode: runExit('npx', ['prisma', 'migrate', 'status'], {
        cwd: SERVER_DIR,
      }),
    })
  );
  checks.push(
    evaluateIntegrationSuite({
      exitCode: runExit('npm', ['run', 'test:integration'], {
        cwd: SERVER_DIR,
      }),
    })
  );

  const report = buildVolumeReport({ checks, lockWaits, rows, thresholdSec });
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.passed ? 0 : 1);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error) => {
    console.error(`::error::migration-volume-verify: ${error.message}`);
    process.exit(1);
  });
}
