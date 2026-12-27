#!/usr/bin/env node

// ============================================================================
// business-kpi-monitoring.mjs — ERP process-health KPI verification
// (Stage 11, change `ci-stage11-business-kpi-monitoring`).
// ADVISORY: dashboard/reporting only; excluido de los agregadores
// stage11-monitoring / stage11-complete; sin job en deploy.yml.
// ============================================================================
// Subcomandos:
//   verify [--metrics path] [--out path]
//     Valida que los contadores ERP process-health existan en el archivo de
//     métricas con labels mínimos (module/type/role + traffic_marker) y sin PII.
//
// Exit: 0 PASS; 1 FAIL; 2 uso/lectura/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';

export const REPORT_KIND = 'stage11-business-kpi-monitoring';
export const DEFAULT_METRICS_PATH =
  'apps/server/src/socket/monitor/business-kpi-metrics.ts';
export const DEFAULT_VERIFY_OUT_PATH =
  'stage11-reports/business-kpi-monitoring.json';
export const PIPELINE_MARK =
  'ci-stage11-business-kpi-monitoring [ADVISORY] (exists)';

export const KPI_COUNTERS = [
  'erp_orders_created_total',
  'erp_inventory_movements_total',
  'erp_users_active_total',
  'erp_errors_total',
];

// Labels permitidos por counter (minimal, no PII)
export const ALLOWED_LABELS = {
  erp_orders_created_total: ['module', 'traffic_marker'],
  erp_inventory_movements_total: ['type', 'traffic_marker'],
  erp_users_active_total: ['role', 'traffic_marker'],
  erp_errors_total: ['module', 'traffic_marker'],
};

// Labels prohibidos (PII)
export const FORBIDDEN_LABELS = [
  'user_id',
  'email',
  'name',
  'phone',
  'address',
  'ip',
  'session_id',
  'customer_id',
];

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

function readText(root, relPath) {
  const full = path.resolve(root, relPath);
  try {
    return fs.readFileSync(full, 'utf8');
  } catch {
    return null;
  }
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n');
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = process.argv[2];
  const root = process.cwd();
  const metricsPath = args.metrics || DEFAULT_METRICS_PATH;
  const outPath = args.out || DEFAULT_VERIFY_OUT_PATH;

  if (command !== 'verify') {
    console.error(
      'Uso: business-kpi-monitoring.mjs verify [--metrics path] [--out path]'
    );
    process.exit(2);
  }

  const metricsText = readText(root, metricsPath);
  if (metricsText === null) {
    console.error(`✖ No se pudo leer ${metricsPath}`);
    process.exit(2);
  }

  const failures = [];

  // Verificar que cada counter exista
  for (const counter of KPI_COUNTERS) {
    if (!metricsText.includes(counter)) {
      failures.push(`Counter faltante: ${counter}`);
    }
  }

  // Verificar labels mínimos (traffic_marker para exclusión de smoke)
  for (const [counter, labels] of Object.entries(ALLOWED_LABELS)) {
    for (const label of labels) {
      if (!metricsText.includes(`'${label}'`)) {
        failures.push(`${counter}: label faltante '${label}'`);
      }
    }
  }

  // Verificar no-PII: ningún label prohibido
  for (const forbidden of FORBIDDEN_LABELS) {
    if (metricsText.includes(`'${forbidden}'`)) {
      failures.push(`PII detectado: label prohibido '${forbidden}'`);
    }
  }

  // Verificar exclusión de smoke traffic
  if (!metricsText.includes('traffic_marker')) {
    failures.push('Falta traffic_marker para exclusión de smoke traffic');
  }

  const result = {
    kind: REPORT_KIND,
    timestamp: new Date().toISOString(),
    metricsPath,
    checks: {
      countersPresent: KPI_COUNTERS.every((c) => metricsText.includes(c)),
      minimalLabels: Object.entries(ALLOWED_LABELS).every(([, labels]) =>
        labels.every((l) => metricsText.includes(`'${l}'`))
      ),
      noPii: !FORBIDDEN_LABELS.some((l) => metricsText.includes(`'${l}'`)),
      smokeExclusion: metricsText.includes('traffic_marker'),
    },
    failures,
    status: failures.length === 0 ? 'PASS' : 'FAIL',
  };

  writeJson(path.resolve(root, outPath), result);

  if (failures.length > 0) {
    console.error('❌ Business KPI monitoring FAIL:');
    for (const f of failures) console.error(`   ${f}`);
    process.exit(1);
  }

  console.log(
    '✅ Business KPI monitoring PASS: contadores ERP process-health verificados'
  );
}

main();
