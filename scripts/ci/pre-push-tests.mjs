#!/usr/bin/env node

import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const WORKSPACES = {
  'apps/client': 'client-react',
  'apps/server': 'server-express',
};

function runCommand(args, { cwd }) {
  return spawnSync('npm', args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
}

/**
 * Comprueba si PostgreSQL acepta conexiones TCP (change
 * `ci-unit-test-optimization`, D7/task 7b.1). Timeout acotado para no
 * bloquear el hook de pre-push.
 */
export function checkDatabaseAvailability({
  host = 'localhost',
  port = 5432,
  timeoutMs = 1500,
} = {}) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    let settled = false;
    const finish = (available) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(available);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

async function runChangedTests(
  workspace,
  {
    root = ROOT,
    runCommand: run = runCommand,
    isDatabaseAvailable = checkDatabaseAvailability,
    dbHost = 'localhost',
    dbPort = 5432,
  } = {}
) {
  const packageName = WORKSPACES[workspace];
  if (!packageName) {
    console.error(`Unknown test workspace: ${workspace}`);
    return 2;
  }

  // Sin PostgreSQL: skip con aviso visible y exit 0 (no bloquear el push).
  let dbAvailable = false;
  try {
    dbAvailable = await isDatabaseAvailable({ host: dbHost, port: dbPort });
  } catch {
    dbAvailable = false;
  }
  if (!dbAvailable) {
    console.warn(
      `⚠️ ${workspace}: PostgreSQL no está disponible en ${dbHost}:${dbPort}; ` +
        'scoped tests skipped (push not blocked).'
    );
    return 0;
  }

  const reportsDir = path.join(root, workspace, 'reports');
  const reportPath = path.join(reportsDir, 'pre-push-vitest-results.json');
  fs.mkdirSync(reportsDir, { recursive: true });
  fs.rmSync(reportPath, { force: true });

  console.log(`Running changed tests for ${workspace}...`);
  const scoped = run(
    [
      'run',
      'test:changed',
      `--workspace=${packageName}`,
      '--',
      '--reporter=default',
      '--reporter=json',
      `--outputFile.json=${reportPath}`,
    ],
    { cwd: root }
  );
  // Cualquier fallo del run scoped (incluido error de DB) se propaga tal cual:
  // nunca se oculta con un fallback a la suite completa.
  if (scoped.status !== 0) return scoped.status ?? 1;

  let testCount = null;
  try {
    const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
    if (Number.isInteger(report.numTotalTests) && report.numTotalTests >= 0) {
      testCount = report.numTotalTests;
    }
  } catch {
    // Reporte ausente o inválido: no es evidencia de que se ejecutaran tests.
  }

  // El diff no seleccionó tests: skip con aviso, SIN fallback a suite completa.
  if (testCount === 0) {
    console.warn(
      `⚠️ ${workspace}: the changed selection executed zero tests; ` +
        'skipping (no full-suite fallback).'
    );
    return 0;
  }

  // Único caso con fallback: el run scoped tuvo éxito pero no generó el JSON.
  if (testCount === null) {
    console.warn(
      `⚠️ ${workspace}: the JSON test report is unavailable; falling back to the full unit suite.`
    );
    const full = run(['run', 'test:unit', `--workspace=${packageName}`], {
      cwd: root,
    });
    return full.status ?? 1;
  }

  console.log(
    `✅ ${workspace}: changed selection executed ${testCount} test(s).`
  );
  return 0;
}

export { runChangedTests };

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const status = await runChangedTests(process.argv[2]);
  process.exit(status);
}
