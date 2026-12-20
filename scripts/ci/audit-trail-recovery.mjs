#!/usr/bin/env node

// ============================================================================
// audit-trail-recovery.mjs — Recovery test + hash verification (Stage 11).
// Change `cd-stage11-audit-trail-export`.
// ============================================================================
// Verifica un export de audit trail contra su manifiesto SHA-256:
//   - manifiesto válido, hashes y tamaños de cada archivo
//   - sin archivos faltantes ni inesperados
//   - configuración de almacenamiento inmutable (Object Lock) si está presente
//   - restauración opcional a `--restore-dir` y re-verificación de hashes
//
// Governance/compliance: no es gate de merge; el workflow lo ejecuta como
// prueba periódica de recuperación.
//
// Uso:
//   node scripts/ci/audit-trail-recovery.mjs --dir audit-trail/export \
//     [--restore-dir audit-trail/restore] [--now ISO] \
//     [--out audit-trail-recovery/recovery-report.json]
//
// Exit: 0 PASS; 1 FAIL; 2 uso/lectura/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import {
  MANIFEST_NAME,
  sha256,
  verifyManifestIntegrity,
} from './audit-trail-export.mjs';

export const RECOVERY_KIND = 'stage11-audit-trail-recovery';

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
      args[token.slice(2)] = true;
    }
  }
  return args;
}

function parseDate(value) {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function recoverAuditTrail({
  dir,
  manifest,
  restoreDir = null,
  now = new Date(),
} = {}) {
  const nowDate = now instanceof Date ? now : parseDate(now);
  const errors = [];
  if (!nowDate) {
    return {
      verdict: 'FAIL',
      checks: {},
      errors: ['now must be a valid date'],
      filesVerified: 0,
      restore: null,
    };
  }
  if (!dir) {
    return {
      verdict: 'FAIL',
      checks: {},
      errors: ['dir is required'],
      filesVerified: 0,
      restore: null,
    };
  }
  if (manifest === undefined) {
    try {
      manifest = JSON.parse(
        fs.readFileSync(path.join(dir, MANIFEST_NAME), 'utf8')
      );
    } catch (error) {
      return {
        verdict: 'FAIL',
        checks: { manifest: false },
        errors: [`Cannot read ${MANIFEST_NAME}: ${error.message}`],
        filesVerified: 0,
        restore: null,
      };
    }
  }
  const integrity = verifyManifestIntegrity({ dir, manifest });
  errors.push(...integrity.errors);
  const checks = { ...integrity.checks };

  // Retention must still be active for a compliance export.
  if (
    manifest?.storage &&
    parseDate(manifest.storage.retainUntil) &&
    parseDate(manifest.storage.retainUntil).getTime() <= nowDate.getTime()
  ) {
    errors.push('storage retainUntil is not in the future (retention expired)');
    checks.storage = false;
  }

  let restore = null;
  if (restoreDir) {
    try {
      fs.mkdirSync(restoreDir, { recursive: true });
      fs.copyFileSync(
        path.join(dir, MANIFEST_NAME),
        path.join(restoreDir, MANIFEST_NAME)
      );
      let restored = 0;
      for (const entry of manifest?.files ?? []) {
        const source = path.join(dir, entry.path);
        const target = path.join(restoreDir, entry.path);
        if (!fs.existsSync(source)) continue;
        fs.copyFileSync(source, target);
        const content = fs.readFileSync(target);
        if (sha256(content) !== entry.sha256) {
          errors.push(`restored hash mismatch for ${entry.path}`);
          continue;
        }
        restored += 1;
      }
      const restoredIntegrity = verifyManifestIntegrity({
        dir: restoreDir,
        manifest,
      });
      if (restoredIntegrity.verdict !== 'PASS') {
        errors.push(...restoredIntegrity.errors.map((e) => `restore: ${e}`));
      }
      restore = {
        restoreDir,
        restored,
        verified: restoredIntegrity.verdict === 'PASS' && restored > 0,
      };
      checks.restore = restore.verified;
    } catch (error) {
      errors.push(`restore failed: ${error.message}`);
      restore = { restoreDir, restored: 0, verified: false };
      checks.restore = false;
    }
  }

  return {
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    checks,
    errors,
    filesVerified: integrity.filesVerified,
    restore,
    generatedAt: nowDate.toISOString(),
  };
}

function main(argv) {
  const args = parseArgs(argv);
  const dir = args.dir || 'audit-trail/export';
  const restoreDir = args['restore-dir'] || null;
  const nowDate = args.now ? parseDate(args.now) : new Date();
  if (args.now && !nowDate) {
    console.error(`Invalid --now value: ${args.now}`);
    return 2;
  }
  const result = recoverAuditTrail({ dir, restoreDir, now: nowDate });
  const report = {
    kind: RECOVERY_KIND,
    dir,
    ...result,
  };
  const outPath = args.out || 'audit-trail-recovery/recovery-report.json';
  try {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  } catch (error) {
    console.error(`Cannot write report ${outPath}: ${error.message}`);
    return 2;
  }
  console.log(
    `Audit trail recovery ${result.verdict} (${result.filesVerified} file(s) verified)`
  );
  return result.verdict === 'PASS' ? 0 : 1;
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  const urlPath = new URL(import.meta.url).pathname.replace(
    /^\/([A-Za-z]:)/,
    '$1'
  );
  return path.resolve(process.argv[1]) === path.resolve(urlPath);
})();

if (isDirectRun) {
  process.exitCode = main(process.argv.slice(2));
}
