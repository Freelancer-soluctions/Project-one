#!/usr/bin/env node
/**
 * Baseline-ratchet del gate de accesibilidad (spec `ci-a11y-gate`, D2/D4 y
 * task 0.2/0.3).
 *
 * El proyecto Playwright `a11y` (`e2e/playwright.a11y.config.js`) escribe un
 * JSON por página en `e2e/a11y-reports/violations/` con las violaciones de
 * axe-core (`AxeBuilder.analyze()`). Este script agrega esos reports y los
 * compara contra el baseline versionado `e2e/a11y-baseline.json`:
 *
 *   - una violación conocida (fingerprint presente en el baseline) NO falla;
 *   - una violación NUEVA de impacto `critical` o `serious` falla (≥1);
 *   - más de `MAX_NEW_MODERATE` violaciones nuevas `moderate` falla;
 *   - `minor` se reporta y nunca bloquea.
 *
 * La huella es estable a cambios de texto: `url::regla::selector`. El baseline
 * solo se actualiza con `--update` ejecutado por una persona y revisado en PR;
 * ningún workflow lo escribe (misma política que la lista de flaky).
 *
 * Uso:
 *   node scripts/ci/a11y-baseline.mjs \
 *     --reports-dir=e2e/a11y-reports/violations \
 *     --baseline=e2e/a11y-baseline.json \
 *     [--json-out=a11y-summary.json] [--update]
 *
 * Exit codes: 0 gate OK, 1 violaciones nuevas sobre el umbral o report ilegible,
 * 2 error de uso.
 */
import fs from 'node:fs';
import path from 'node:path';

/** Máximo de violaciones NUEVAS de impacto `moderate` toleradas. */
export const MAX_NEW_MODERATE = 5;
/** Impactos que bloquean con una sola violación nueva. */
export const BLOCKING_IMPACTS = ['critical', 'serious'];

function parseArgs(argv) {
  const args = {
    reportsDir: 'e2e/a11y-reports/violations',
    baseline: 'e2e/a11y-baseline.json',
    jsonOut: null,
    update: false,
  };
  for (const arg of argv) {
    if (arg === '--update') {
      args.update = true;
      continue;
    }
    const match = arg.match(/^--([^=]+)(?:=(.*))?$/);
    if (!match) continue;
    const [, key, value] = match;
    if (key === 'reports-dir') args.reportsDir = value ?? args.reportsDir;
    else if (key === 'baseline') args.baseline = value ?? args.baseline;
    else if (key === 'json-out') args.jsonOut = value ?? null;
  }
  return args;
}

/** Huella estable de una violación concreta (regla + selector + página). */
export function fingerprint(url, violation, node) {
  const target = Array.isArray(node?.target)
    ? node.target.join(' ')
    : String(node?.target ?? '');
  return `${url}::${violation.id}::${target}`;
}

/**
 * Extrae las violaciones de un report de página. Falla ruidosamente si el
 * report no tiene la forma esperada: un report vacío no debe parecer limpio.
 */
export function readReport(filePath) {
  let report;
  try {
    report = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`report ilegible ${filePath}: ${error.message}`);
  }
  if (!report || !Array.isArray(report.violations)) {
    throw new Error(`report sin array "violations": ${filePath}`);
  }
  const url = String(report.url ?? path.basename(filePath));
  const entries = [];
  for (const violation of report.violations) {
    const nodes =
      Array.isArray(violation.nodes) && violation.nodes.length
        ? violation.nodes
        : [{}];
    for (const node of nodes) {
      entries.push({
        fingerprint: fingerprint(url, violation, node),
        url,
        rule: violation.id,
        impact: violation.impact ?? 'unknown',
        help: violation.help ?? '',
        target: Array.isArray(node.target) ? node.target.join(' ') : '',
      });
    }
  }
  return entries;
}

/** Lee todos los `*.json` de un directorio (un report por página). */
export function readReports(reportsDir) {
  let files;
  try {
    files = fs
      .readdirSync(reportsDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
      .map((entry) => path.join(reportsDir, entry.name))
      .sort();
  } catch (error) {
    throw new Error(`no se pudo leer ${reportsDir}: ${error.message}`);
  }
  if (!files.length) {
    throw new Error(`sin reports de a11y en ${reportsDir}`);
  }
  return files.flatMap(readReport);
}

/** Baseline por defecto: vacío (gate estricto desde el día 1). */
export function emptyBaseline() {
  return {
    version: 1,
    thresholds: {
      blockingImpacts: BLOCKING_IMPACTS,
      maxNewModerate: MAX_NEW_MODERATE,
    },
    violations: [],
  };
}

export function readBaseline(baselinePath) {
  if (!fs.existsSync(baselinePath)) return emptyBaseline();
  const parsed = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  if (!parsed || !Array.isArray(parsed.violations)) {
    throw new Error(`baseline sin array "violations": ${baselinePath}`);
  }
  return parsed;
}

/**
 * Compara violaciones actuales contra el baseline.
 * @returns {{ known: object[], newViolations: object[], stale: string[], blocking: object[] }}
 */
export function compareBaseline(current, baseline) {
  const knownFingerprints = new Set(
    baseline.violations.map((entry) =>
      typeof entry === 'string' ? entry : entry.fingerprint
    )
  );
  const currentFingerprints = new Set(
    current.map((entry) => entry.fingerprint)
  );

  const known = current.filter((entry) =>
    knownFingerprints.has(entry.fingerprint)
  );
  const newViolations = current.filter(
    (entry) => !knownFingerprints.has(entry.fingerprint)
  );
  const stale = [...knownFingerprints].filter(
    (entry) => !currentFingerprints.has(entry)
  );

  const blocking = newViolations.filter((entry) =>
    BLOCKING_IMPACTS.includes(entry.impact)
  );
  const newModerate = newViolations.filter(
    (entry) => entry.impact === 'moderate'
  );
  if (newModerate.length > MAX_NEW_MODERATE) blocking.push(...newModerate);

  return { known, newViolations, stale, blocking };
}

function writeBaseline(baselinePath, current) {
  const baseline = {
    version: 1,
    generatedBy: 'npm run a11y:baseline:update',
    thresholds: {
      blockingImpacts: BLOCKING_IMPACTS,
      maxNewModerate: MAX_NEW_MODERATE,
    },
    violations: current
      .map((entry) => ({
        fingerprint: entry.fingerprint,
        rule: entry.rule,
        impact: entry.impact,
        url: entry.url,
      }))
      .sort((a, b) => a.fingerprint.localeCompare(b.fingerprint)),
  };
  fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
  fs.writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`);
}

function main() {
  const args = parseArgs(process.argv.slice(2));

  let current;
  try {
    current = readReports(args.reportsDir);
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exit(1);
  }

  if (args.update) {
    writeBaseline(args.baseline, current);
    console.log(
      `Baseline actualizado (${current.length} violaciones conocidas) en ${args.baseline}. ` +
        'Requiere revisión humana en el PR.'
    );
    process.exit(0);
  }

  let baseline;
  try {
    baseline = readBaseline(args.baseline);
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exit(1);
  }

  const result = compareBaseline(current, baseline);
  const byImpact = (impact) =>
    result.newViolations.filter((entry) => entry.impact === impact).length;
  const summary = {
    reports: args.reportsDir,
    total: current.length,
    known: result.known.length,
    new: {
      critical: byImpact('critical'),
      serious: byImpact('serious'),
      moderate: byImpact('moderate'),
      minor: byImpact('minor'),
    },
    stale: result.stale.length,
    blocking: result.blocking.map((entry) => entry.fingerprint),
  };

  console.log('## Accessibility gate — baseline ratchet');
  console.log('');
  console.log(
    `Violaciones actuales: ${summary.total} · conocidas: ${summary.known} · nuevas: ${result.newViolations.length}`
  );
  console.log(
    `Nuevas por impacto: critical=${summary.new.critical} serious=${summary.new.serious} ` +
      `moderate=${summary.new.moderate} minor=${summary.new.minor}`
  );
  console.log(
    `Umbral: ${BLOCKING_IMPACTS.join('/')} ≥1 falla; moderate >${MAX_NEW_MODERATE} falla.`
  );

  if (result.stale.length) {
    console.log(
      `\nBaseline obsoleto: ${result.stale.length} huella(s) ya no aparecen (se pueden borrar con --update).`
    );
  }

  if (result.blocking.length) {
    console.error('\n❌ Violaciones nuevas sobre el umbral:');
    for (const entry of result.blocking) {
      console.error(
        `   [${entry.impact}] ${entry.rule} ${entry.url} ${entry.target}`
      );
    }
    if (args.jsonOut)
      fs.writeFileSync(args.jsonOut, JSON.stringify(summary, null, 2));
    process.exit(1);
  }

  console.log(
    '\n✅ Sin violaciones nuevas que bloqueen (las conocidas del baseline están aceptadas y con expiración revisada).'
  );
  if (args.jsonOut)
    fs.writeFileSync(args.jsonOut, JSON.stringify(summary, null, 2));
  process.exit(0);
}

if (process.argv[1] && process.argv[1].endsWith('a11y-baseline.mjs')) {
  main();
}
