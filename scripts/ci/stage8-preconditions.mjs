#!/usr/bin/env node

// ============================================================================
// stage8-preconditions.mjs — precondiciones de Stage 8
// (change `ci-stage8-performance-preconditions`).
// ============================================================================
// Registra por corrida:
//   - orden: Stage 8 solo tras Stage 7 en success;
//   - paridad staging↔producción documentada (`docs/ci-cd/stage8-parity.json`):
//     si difiere → `comparative-only` (regresión), nunca capacity;
//   - registro: digest, commit, runner, fecha (tags k6);
//   - CPU k6: límite 80% (por encima → corrida INVÁLIDA);
//   - AWS: sin `AWS_PENTEST_APPROVAL_REF` + confirmación EKS → volumen smoke;
//   - terceros en stub y datos sembrados/limpiados (flags de la corrida).
//
// Escribe `stage8-preconditions.json`. Las precondiciones son documentales
// ("sin gate"): el script no bloquea el pipeline; los consumidores (load gate,
// veredicto) usan `capacityClaim` y `volumeMode`.
//
// Uso:
//   node scripts/ci/stage8-preconditions.mjs \
//     --out e2e/performance-reports/stage8-preconditions.json \
//     [--parity-file docs/ci-cd/stage8-parity.json]
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PARITY_FIELDS = [
  'replicas',
  'requestsLimits',
  'hpa',
  'rateLimit',
  'dataVolume',
];
export const K6_CPU_LIMIT_PCT = 80;
export const SIMULATED_EVENTS_MIN_WEEKS = 2;

/** Compara la paridad documentada staging↔producción. */
export function evaluateParity(manifest) {
  const rawFields = Array.isArray(manifest?.fields)
    ? manifest.fields
    : PARITY_FIELDS;
  const fields = rawFields.length > 0 ? rawFields : PARITY_FIELDS;
  const staging = manifest?.staging ?? {};
  const production = manifest?.production ?? {};
  const differences = [];
  const populated = fields.every(
    (field) =>
      typeof staging[field] === 'string' &&
      staging[field].trim() !== '' &&
      typeof production[field] === 'string' &&
      production[field].trim() !== ''
  );
  for (const field of fields) {
    if ((staging[field] ?? null) !== (production[field] ?? null)) {
      differences.push(field);
    }
  }
  const equal = populated && differences.length === 0;
  return {
    documented: populated,
    equal,
    capacityClaim: equal ? 'capacity' : 'comparative-only',
    differences,
    fields,
  };
}

/** Valida el uso de CPU del generador k6 (<= 80%). */
export function evaluateK6Cpu(observedPct) {
  if (typeof observedPct !== 'number' || !Number.isFinite(observedPct)) {
    return {
      observedPct: null,
      limitPct: K6_CPU_LIMIT_PCT,
      valid: true,
      note: 'CPU no medida',
    };
  }
  const valid = observedPct <= K6_CPU_LIMIT_PCT;
  return {
    observedPct,
    limitPct: K6_CPU_LIMIT_PCT,
    valid,
    note: valid
      ? `CPU ${observedPct}% <= ${K6_CPU_LIMIT_PCT}%`
      : `CPU ${observedPct}% > ${K6_CPU_LIMIT_PCT}%: corrida INVÁLIDA`,
  };
}

/**
 * Política de volumen AWS: solo con aprobación y confirmación EKS escrita
 * (o Simulated Events >= 2 semanas) se puede subir por encima de smoke.
 */
export function evaluateAwsVolume({
  approvalRef = '',
  eksConfirmationRef = '',
  simulatedEventsWeeks = 0,
} = {}) {
  const hasApproval = String(approvalRef).trim() !== '';
  const hasConfirmation =
    String(eksConfirmationRef).trim() !== '' ||
    Number(simulatedEventsWeeks) >= SIMULATED_EVENTS_MIN_WEEKS;
  const fullVolume = hasApproval && hasConfirmation;
  return {
    approvalRefPresent: hasApproval,
    eksConfirmationPresent: hasConfirmation,
    simulatedEventsWeeks: Number(simulatedEventsWeeks) || 0,
    volumeMode: fullVolume ? 'full' : 'smoke-level',
    note: fullVolume
      ? 'Aprobación AWS + confirmación EKS presentes: volumen completo permitido'
      : 'Sin aprobación AWS/EKS: el volumen queda en nivel smoke (no se sube)',
  };
}

export function evaluateStage8Preconditions({
  stage7Result = '',
  parityManifest = null,
  registry = {},
  k6CpuPct = null,
  aws = {},
  thirdPartiesStubbed = false,
  dataSeeded = false,
  dataCleaned = false,
} = {}) {
  const afterStage7 = stage7Result === 'success';
  const parity = evaluateParity(parityManifest ?? {});
  const k6Cpu = evaluateK6Cpu(k6CpuPct);
  const awsVolume = evaluateAwsVolume(aws);
  const tags = {
    digest: registry.digest || 'unknown',
    commit: registry.commit || 'unknown',
    runner: registry.runner || 'unknown',
    date: registry.date || new Date().toISOString(),
  };
  const errors = [];
  if (!afterStage7) errors.push('Stage 8 solo corre tras Stage 7 en success');
  if (!parity.documented)
    errors.push('paridad staging↔producción sin documentar');
  if (!k6Cpu.valid) errors.push(k6Cpu.note);
  if (!thirdPartiesStubbed) errors.push('terceros no declarados en stub');
  if (!dataSeeded) errors.push('datos no declarados como sembrados');
  if (!dataCleaned) errors.push('datos no declarados como limpiados');

  return {
    afterStage7,
    ordering: { stage7Result, orderingEnforced: afterStage7 },
    parity,
    registry: { ...tags, tags },
    k6Cpu,
    aws: awsVolume,
    thirdPartiesStubbed: thirdPartiesStubbed === true,
    data: { seeded: dataSeeded === true, cleaned: dataCleaned === true },
    errors,
  };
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
  if (!args.out) {
    console.error('✖ --out es obligatorio');
    return 2;
  }
  const env = process.env;
  const parityPath = path.resolve(
    args['parity-file'] || 'docs/ci-cd/stage8-parity.json'
  );
  let parityManifest = null;
  if (fs.existsSync(parityPath)) {
    try {
      parityManifest = JSON.parse(fs.readFileSync(parityPath, 'utf8'));
    } catch (error) {
      console.error(`✖ paridad inválida: ${error.message}`);
      parityManifest = null;
    }
  } else {
    console.error(`⚠ archivo de paridad ausente: ${parityPath}`);
  }

  const cpuRaw = args['k6-cpu-pct'] ?? env.K6_CPU_PCT;
  const k6CpuPct =
    cpuRaw !== undefined && cpuRaw !== '' ? Number(cpuRaw) : null;

  const result = evaluateStage8Preconditions({
    stage7Result: env.STAGE7_RESULT || '',
    parityManifest,
    registry: {
      digest: env.RUN_DIGEST || '',
      commit: env.RUN_COMMIT || env.GITHUB_SHA || '',
      runner: env.RUN_RUNNER || env.RUNNER_NAME || '',
      date: env.RUN_DATE || new Date().toISOString(),
    },
    k6CpuPct,
    aws: {
      approvalRef: env.AWS_PENTEST_APPROVAL_REF || '',
      eksConfirmationRef: env.AWS_EKS_CONFIRMATION_REF || '',
      simulatedEventsWeeks: env.AWS_SIMULATED_EVENTS_WEEKS || 0,
    },
    thirdPartiesStubbed: env.THIRD_PARTIES_STUBBED === 'true',
    dataSeeded: env.STAGE8_DATA_SEEDED === 'true',
    dataCleaned: env.STAGE8_DATA_CLEANED === 'true',
  });

  const report = {
    version: 1,
    kind: 'stage8-preconditions',
    generatedAt: new Date().toISOString(),
    ...result,
  };
  const outPath = path.resolve(args.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);

  console.log(
    `Stage 8 preconditions: parity=${report.parity.capacityClaim} volume=${report.aws.volumeMode} k6Cpu=${report.k6Cpu.valid ? 'ok' : 'INVÁLIDA'}`
  );
  for (const error of report.errors) console.log(`  - ${error}`);
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
