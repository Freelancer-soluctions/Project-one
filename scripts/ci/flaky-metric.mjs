#!/usr/bin/env node
/**
 * Métrica semanal de flakiness (change `coverage-tripwire-stage-2d`, D8,
 * spec `ci-flaky-quarantine`, task 5.3).
 *
 * Agrega los artifacts de las corridas de `ci.yml` de la ventana de 14 días
 * (descargados por el workflow vía GitHub API a `.flaky-data/`) y produce:
 *
 *   - candidatos a cuarentena: ≥ MIN_RUNS ejecuciones y pass-rate < PASS_RATE_MIN
 *   - "insufficient data": < MIN_RUNS ejecuciones (NO se markan, se listan)
 *   - flaky: test que pasó tras ≥1 retry (evidencia del reporter custom)
 *   - share de cuarentena: entradas en `.github/flaky-quarantine.yml` sobre el
 *     total de tests de la suite; alerta advisory al alcanzar QUARANTINE_SHARE_MAX
 *
 * ENTRADAS ESPERADAS ( `.flaky-data/<workspace>/<run-id>/…` )
 *   reports/junit.xml          → pass/fail por test (estado final)
 *   reports/flaky-retries.json → retryCount/flaky por test (mismo test id)
 *
 * El cruce de las dos fuentes es lo que permite distinguir "verde limpio" de
 * "verde tras retry" (el JUnit colapsa los retries — ver el reporter custom).
 *
 * Uso:
 *   node scripts/ci/flaky-metric.mjs --data-dir=.flaky-data \
 *        --quarantine=.github/flaky-quarantine.yml [--json-out=out.json]
 *
 * Exit codes:
 *   0  métrica calculada (los candidatos y la alerta son ADVISORY por diseño)
 *   1  datos ausentes o ilegibles (falla ruidosamente: una métrica vacía
 *      reportando "todo verde" sería peor que no tener métrica)
 *   2  error de uso
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseQuarantine } from './quarantine-exclude.mjs';

/** Ventana de observación (spec `ci-flaky-quarantine`). */
const WINDOW_DAYS = 14;
/** Mínimo de ejecuciones para poder emitir veredicto sobre un test. */
const MIN_RUNS = 10;
/**
 * Pass-rate por debajo del cual el test es candidato a cuarentena.
 * 0.95 = alineación con BuildPulse (§23.3, change `ci-flaky-policy-update`);
 * antes era 0.7, desviación corregida.
 */
const PASS_RATE_MIN = 0.95;
/** Share de cuarentena sobre el total de la suite que dispara alerta advisory. */
const QUARANTINE_SHARE_MAX = 0.01;
/**
 * Política de failure-rate (change `ci-unit-test-optimization`, D4): un test
 * con ≥3 fallos en sus últimos 5 runs es candidato a propuesta de cuarentena.
 */
const FAILURE_RATE_WINDOW = 5;
const FAILURE_RATE_MIN_FAILURES = 3;
/**
 * Runs consecutivos en verde para proponer la retirada de cuarentena
 * ("auto-move to Fixed" se limita a PROPONER: el merge lo hace un humano).
 */
const CONSECUTIVE_RUNS_FOR_RESTORATION = 5;

/**
 * Protected paths (spec `ci-flaky-quarantine`): nunca se propone cuarentena
 * para auth, pagos, migraciones DB, contract tests ni security gates.
 */
const PROTECTED_PATH_PATTERNS = [
  /(^|\/)(auth|authentication|authorization)(\/|$)/i,
  /(^|\/)(pagos?|payments?|billing)(\/|$)/i,
  /(^|\/)(migrations?|migrate)(\/|$)/i,
  /\.contract\.(test|spec)\./i,
  /(^|\/)(contract|contracts)(\/|$)/i,
  /(^|\/)(security)(\/|$)/i,
];

/** ¿La ruta de test pertenece a un protected path (no cuarentenable)? */
export function isProtectedPath(file) {
  const normalized = String(file || '').replace(/\\/g, '/');
  return PROTECTED_PATH_PATTERNS.some((pattern) => pattern.test(normalized));
}

function parseArgs(argv) {
  const args = {
    dataDir: '.flaky-data',
    quarantine: '.github/flaky-quarantine.yml',
    jsonOut: null,
    sha: null,
    proposalsOut: null,
    applyProposals: false,
    consecutiveRuns: CONSECUTIVE_RUNS_FOR_RESTORATION,
    failureRateWindow: FAILURE_RATE_WINDOW,
    failureRateMinFailures: FAILURE_RATE_MIN_FAILURES,
    today: null,
  };
  for (const arg of argv) {
    const match = arg.match(/^--([^=]+)(?:=(.*))?$/);
    if (!match) continue;
    const [, key, value] = match;
    if (key === 'data-dir') args.dataDir = value ?? '.flaky-data';
    else if (key === 'quarantine') args.quarantine = value ?? args.quarantine;
    else if (key === 'json-out') args.jsonOut = value ?? null;
    else if (key === 'proposals-out') args.proposalsOut = value ?? null;
    else if (key === 'apply-proposals') args.applyProposals = true;
    else if (key === 'sha') args.sha = value ?? null;
    else if (key === 'today') args.today = value ?? null;
    else if (key === 'window-days') args.windowDays = Number(value);
    else if (key === 'min-runs') args.minRuns = Number(value);
    else if (key === 'pass-rate-min') args.passRateMin = Number(value);
    else if (key === 'consecutive-runs') args.consecutiveRuns = Number(value);
    else if (key === 'failure-rate-window')
      args.failureRateWindow = Number(value);
    else if (key === 'failure-rate-min-failures')
      args.failureRateMinFailures = Number(value);
  }
  return args;
}

/**
 * Extrae `<testcase classname=… name=…>` y si tiene hijos `<failure>`/`<skipped/>`
 * de un JUnit XML. Parser intencionadamente mínimo: los artifacts los genera el
 * reporter `junit` de Vitest, con estructura plana y sin DTD ni entidades.
 */
export function parseJUnit(xml) {
  const results = [];
  // Spliteo por etiqueta de apertura para que cada `<testcase>` se revise con su
  // cuerpo hasta el cierre correspondiente (un un regex alterno con `*?` perezoso
  // puede aparejar el cierre de un testcase con el del siguiente).
  const openRe = /<testcase\b([^>]*?)(\/?)>/g;
  const closeTag = '</testcase>';
  let match;
  while ((match = openRe.exec(xml)) !== null) {
    const attrs = match[1] ?? '';
    const selfClosing = match[2] === '/';
    // `\bname=` evita que `name=` case dentro de `classname=`.
    const classname = (attrs.match(/\bclassname="([^"]*)"/) || [])[1] ?? '';
    const name = (attrs.match(/\bname="([^"]*)"/) || [])[1] ?? '';
    if (!classname && !name) continue;

    let body = '';
    if (!selfClosing) {
      const closeIndex = xml.indexOf(closeTag, openRe.lastIndex);
      body = closeIndex === -1 ? '' : xml.slice(openRe.lastIndex, closeIndex);
      if (closeIndex !== -1) openRe.lastIndex = closeIndex + closeTag.length;
    }

    results.push({
      key: `${classname}::${name}`,
      classname,
      name,
      failed: /<failure\b/.test(body),
      errored: /<error\b/.test(body),
      skipped: /<skipped\b/.test(body),
    });
  }
  return results;
}

/** Lee el artefacto del reporter custom (retryCount/flaky por test). */
function readRetryEvidence(filePath) {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const map = new Map();
  for (const test of raw.tests || []) {
    // El reporter custom guarda `name` = título del test; el `name` del JUnit
    // incluye la jerarquía de suites ("Suite B > test x"). Se indexa por varias
    // claves para que el cruce sea robusto ante diferencias de formato:
    // ruta+título exactos, ruta+título desnudo, y título global.
    map.set(`${test.file}::${test.name}`, test);
    map.set(`${test.file}::${bareTitle(test.name)}`, test);
    map.set(`title::${test.name}`, test);
  }
  return map;
}

/** Normaliza un nombre de test quitando la jerarquía de suites ("A > B > c" → "c"). */
function bareTitle(name) {
  // El JUnit de Vitest escapa `>` como `&gt;` en el atributo `name`: hay que
  // des-escapar ANTES de cortar por `>` o la jerarquía nunca se separa.
  const decoded = String(name)
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
  const parts = decoded.split('>').map((p) => p.trim());
  return parts[parts.length - 1] || decoded.trim();
}

/** Lista recursivamente los artifacts JUnit bajo un directorio de datos. */
function collectRunDirs(dataDir) {
  const found = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === 'junit.xml') found.push(full);
    }
  };
  walk(dataDir);
  return found.sort();
}

/**
 * Lee el SHA del commit de un run (si existe) buscando `run-metadata.json`
 * en el directorio del junit o en hasta 3 directorios padre (layout
 * `.flaky-data/<run-id>/<artifact>/reports/junit.xml`).
 */
export function readRunSha(junitFile) {
  let dir = path.dirname(junitFile);
  for (let depth = 0; depth < 4; depth += 1) {
    const candidate = path.join(dir, 'run-metadata.json');
    if (fs.existsSync(candidate)) {
      try {
        const meta = JSON.parse(fs.readFileSync(candidate, 'utf8'));
        if (meta && typeof meta.sha === 'string' && meta.sha.length > 0)
          return meta.sha;
      } catch {
        // metadato ilegible → se sigue buscando hacia arriba
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/**
 * Agrega los resultados. Devuelve candidatos, insufficient-data y flaky, y
 * además la señal cross-run (mismo SHA con outcomes flippantes) y la política
 * de failure-rate (≥3 fallos en los últimos 5 runs).
 * La clave de un test es `fichero::nombre completo del test` (estable entre runs).
 */
export function aggregate(junitFiles, retryEvidenceByJUnit, options = {}) {
  const {
    shaByJUnit = new Map(),
    defaultSha = null,
    failureRateWindow = FAILURE_RATE_WINDOW,
    failureRateMinFailures = FAILURE_RATE_MIN_FAILURES,
  } = options;
  const stats = new Map(); // key → { file, name, runs, passed, flaky, skipped }

  for (const junitFile of junitFiles) {
    const xml = fs.readFileSync(junitFile, 'utf8', 'utf8');
    const cases = parseJUnit(xml);
    const retryMap = retryEvidenceByJUnit.get(junitFile) || new Map();
    const sha = shaByJUnit.get(junitFile) ?? defaultSha ?? null;

    for (const testCase of cases) {
      // El JUnit no distingue "pasa" de "pasa tras retry": se busca la
      // evidencia del reporter custom para marcar el caso flaky. Se prueba el
      // cruce exacto (ruta + título), luego ruta + título desnudo (el JUnit
      // incluye la jerarquía de suites) y por último el título global.
      const bare = bareTitle(testCase.name);
      const retry =
        retryMap.get(`${testCase.classname}::${testCase.name}`) ||
        retryMap.get(`${testCase.classname}::${bare}`) ||
        retryMap.get(`title::${bare}`) ||
        retryMap.get(testCase.name);
      const flaky = retry?.flaky === true || (retry?.retryCount ?? 0) > 0;

      let entry = stats.get(testCase.key);
      if (!entry) {
        entry = {
          file: testCase.classname,
          name: testCase.name,
          runs: 0,
          passed: 0,
          flakyRuns: 0,
          skippedRuns: 0,
          outcomes: [],
          shaOutcomes: new Map(),
        };
        stats.set(testCase.key, entry);
      }
      if (testCase.skipped) {
        entry.skippedRuns += 1;
        continue; // un test omitido no cuenta como ejecución ni como fallo
      }
      const failed = testCase.failed || testCase.errored;
      entry.runs += 1;
      entry.outcomes.push(!failed);
      if (!failed) entry.passed += 1;
      if (flaky && !failed) entry.flakyRuns += 1;
      if (sha) {
        const bucket = entry.shaOutcomes.get(sha) || { passed: 0, failed: 0 };
        if (failed) bucket.failed += 1;
        else bucket.passed += 1;
        entry.shaOutcomes.set(sha, bucket);
      }
    }
  }

  const candidates = [];
  const insufficient = [];
  const flaky = [];
  const crossRunFlaky = [];
  const failureRateFlaky = [];
  const records = [];

  for (const entry of stats.values()) {
    const passRate = entry.runs > 0 ? entry.passed / entry.runs : 0;
    const recent = entry.outcomes.slice(-failureRateWindow);
    const recentFailures = recent.filter((ok) => !ok).length;
    let consecutivePasses = 0;
    for (let i = entry.outcomes.length - 1; i >= 0; i -= 1) {
      if (!entry.outcomes[i]) break;
      consecutivePasses += 1;
    }
    const crossRun = [];
    for (const [sha, bucket] of entry.shaOutcomes) {
      // ≥2 runs del mismo SHA con outcome pass y fail → flaky cross-run.
      if (bucket.passed > 0 && bucket.failed > 0) {
        crossRun.push({
          sha,
          passed: bucket.passed,
          failed: bucket.failed,
          runs: bucket.passed + bucket.failed,
        });
      }
    }
    const record = {
      file: entry.file,
      name: entry.name,
      runs: entry.runs,
      passed: entry.passed,
      passRate: Number(passRate.toFixed(3)),
      flakyRuns: entry.flakyRuns,
      recentFailures,
      consecutivePasses,
      crossRunFlaky: crossRun,
    };
    records.push(record);
    if (entry.flakyRuns > 0) flaky.push(record);
    if (crossRun.length > 0) crossRunFlaky.push(record);
    if (recentFailures >= failureRateMinFailures) failureRateFlaky.push(record);
    if (entry.runs < MIN_RUNS) insufficient.push(record);
    else if (passRate < PASS_RATE_MIN) candidates.push(record);
  }

  const byPassRate = (a, b) => a.passRate - b.passRate;
  candidates.sort(byPassRate);
  flaky.sort((a, b) => b.flakyRuns - a.flakyRuns);
  insufficient.sort((a, b) => a.runs - b.runs);
  crossRunFlaky.sort(byPassRate);
  failureRateFlaky.sort((a, b) => b.recentFailures - a.recentFailures);

  return {
    candidates,
    insufficient,
    flaky,
    crossRunFlaky,
    failureRateFlaky,
    records,
    totalTests: stats.size,
  };
}

/** Cuenta entradas de la lista de cuarentena reutilizando el parser del repo. */
function countQuarantine(quarantineFile) {
  if (!fs.existsSync(quarantineFile)) return 0;
  const src = fs.readFileSync(quarantineFile, 'utf8');
  const lines = src.split(/\r?\n/);
  const start = lines.findIndex((l) =>
    /^quarantine:\s*(\[\s*\])?\s*(#.*)?$/.test(l)
  );
  if (start === -1) return 0;
  if (/^\s*\[\s*\]\s*$/.test(lines[start].slice('quarantine:'.length)))
    return 0;
  let count = 0;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^\S/.test(lines[i]) && lines[i].trim() !== '') break;
    if (/^\s*-\s+test:/.test(lines[i])) count += 1;
  }
  return count;
}

/**
 * Construye las propuestas de cuarentena (additions) y de restauración
 * (removals) a partir de la métrica. NUNCA modifica el fichero de cuarentena:
 * solo produce evidencia para que un PR de bot (merge humano) la aplique.
 */
export function buildProposals({
  result,
  quarantineEntries = [],
  today = new Date().toISOString().slice(0, 10),
  consecutiveRuns = CONSECUTIVE_RUNS_FOR_RESTORATION,
}) {
  const records = result.records || [];
  const quarantined = quarantineEntries.map((entry) => ({
    test: entry.test,
    file: entry.file,
  }));

  const isQuarantined = (record) =>
    quarantined.some(
      (entry) =>
        (entry.test === record.name || entry.test === bareTitle(record.name)) &&
        entry.file === record.file
    );
  const isQuarantinedByTest = (record) =>
    quarantined.some(
      (entry) =>
        entry.test === record.name || entry.test === bareTitle(record.name)
    );

  const eligible = new Map();
  for (const record of [
    ...(result.candidates || []),
    ...(result.crossRunFlaky || []),
    ...(result.failureRateFlaky || []),
  ]) {
    eligible.set(`${record.file}::${record.name}`, record);
  }

  const additions = [];
  const blockedProtected = [];
  for (const record of eligible.values()) {
    if (isQuarantinedByTest(record)) continue;
    if (isProtectedPath(record.file)) {
      blockedProtected.push({ test: record.name, file: record.file });
      continue;
    }
    const reasons = [];
    if (record.crossRunFlaky && record.crossRunFlaky.length > 0) {
      const shas = record.crossRunFlaky
        .map((c) => c.sha.slice(0, 7))
        .join(', ');
      reasons.push(`cross-run flaky (same SHA with flaky outcomes: ${shas})`);
    }
    if (record.runs >= MIN_RUNS && record.passRate < PASS_RATE_MIN) {
      reasons.push(
        `pass-rate ${(record.passRate * 100).toFixed(1)}% in ${record.runs} runs`
      );
    }
    if (record.recentFailures >= FAILURE_RATE_MIN_FAILURES) {
      reasons.push(
        `failure-rate ${record.recentFailures}/${FAILURE_RATE_WINDOW} recent runs`
      );
    }
    additions.push({
      test: record.name,
      file: record.file,
      date: today,
      reason: reasons.join('; ') || 'flaky evidence',
      owner: 'unassigned',
    });
  }

  const removals = [];
  for (const entry of quarantined) {
    const record = records.find(
      (r) =>
        r.file === entry.file &&
        (r.name === entry.test || bareTitle(r.name) === entry.test)
    );
    if (record && record.consecutivePasses >= consecutiveRuns) {
      removals.push({
        test: entry.test,
        file: entry.file,
        consecutivePasses: record.consecutivePasses,
      });
    }
  }

  additions.sort(
    (a, b) => a.file.localeCompare(b.file) || a.test.localeCompare(b.test)
  );
  blockedProtected.sort((a, b) => a.file.localeCompare(b.file));

  return { additions, removals, blockedProtected, isQuarantined };
}

function yamlQuote(value) {
  return `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function yamlUnquote(value) {
  const v = String(value ?? '').trim();
  if (
    (v.startsWith('"') && v.endsWith('"') && v.length > 1) ||
    (v.startsWith("'") && v.endsWith("'") && v.length > 1)
  ) {
    return v.slice(1, -1);
  }
  return v;
}

/**
 * Reescribe el contenido de `.github/flaky-quarantine.yml` aplicando
 * additions/removals. Pensado para ejecutarse en una RAMA DE BOT: el fichero
 * solo cambia en main cuando un humano mergea el PR.
 */
export function rewriteQuarantine(source, additions = [], removals = []) {
  if (additions.length === 0 && removals.length === 0) return source;
  const lines = source.split(/\r?\n/);
  const start = lines.findIndex((l) =>
    /^quarantine:\s*(\[\s*\])?\s*(#.*)?$/.test(l)
  );
  if (start === -1) {
    throw new Error('clave "quarantine:" no encontrada en el fichero');
  }
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^\S/.test(lines[i]) && lines[i].trim() !== '') {
      end = i;
      break;
    }
  }
  if (/^quarantine:\s*\[\s*\]\s*(#.*)?$/.test(lines[start])) {
    lines[start] = 'quarantine:';
  }

  const removeKeys = new Set(removals.map((r) => `${r.test}::${r.file}`));
  const spans = [];
  let current = null;
  for (let i = start + 1; i < end; i += 1) {
    const itemMatch = lines[i].match(/^\s*-\s+test:\s*(.*)$/);
    if (itemMatch) {
      if (current) spans.push({ ...current, endLine: i });
      current = { startLine: i, test: yamlUnquote(itemMatch[1]) };
      continue;
    }
    if (current) {
      const fileMatch = lines[i].match(/^\s+file:\s*(.*)$/);
      if (fileMatch) current.file = yamlUnquote(fileMatch[1]);
    }
  }
  if (current) spans.push({ ...current, endLine: end });

  const drop = new Set();
  for (const span of spans) {
    if (removeKeys.has(`${span.test}::${span.file}`)) {
      for (let i = span.startLine; i < span.endLine; i += 1) drop.add(i);
    }
  }

  const additionLines = [];
  for (const entry of additions) {
    additionLines.push(`  - test: ${yamlQuote(entry.test)}`);
    additionLines.push(`    file: ${yamlQuote(entry.file)}`);
    additionLines.push(`    date: ${yamlQuote(entry.date)}`);
    additionLines.push(`    reason: ${yamlQuote(entry.reason)}`);
    additionLines.push(`    owner: ${yamlQuote(entry.owner)}`);
  }

  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (i === end) out.push(...additionLines);
    if (!drop.has(i)) out.push(lines[i]);
  }
  if (end >= lines.length) out.push(...additionLines);
  return out.join('\n');
}

function renderMarkdown(result, quarantineCount, windowDays, proposals) {
  const {
    candidates,
    insufficient,
    flaky,
    crossRunFlaky = [],
    failureRateFlaky = [],
    totalTests,
  } = result;
  const share = totalTests > 0 ? quarantineCount / totalTests : 0;
  const shareAlert = share >= QUARANTINE_SHARE_MAX;

  const lines = [
    '## Métrica semanal de flakiness',
    '',
    `Ventana: ${windowDays} días · ${totalTests} tests distintos observados · ${quarantineCount} en cuarentena.`,
    '',
    `### Candidatos a cuarentena (≥${MIN_RUNS} ejecuciones y pass-rate <${Math.round(PASS_RATE_MIN * 100)}%)`,
    '',
  ];
  if (!candidates.length) {
    lines.push(
      '_Ninguno: ningún test con datos suficientes cae por debajo del umbral._'
    );
  } else {
    lines.push('| Pass-rate | Ejecuciones | Test | Fichero |');
    lines.push('| --- | --- | --- | --- |');
    for (const c of candidates) {
      lines.push(
        `| ${(c.passRate * 100).toFixed(1)}% | ${c.runs} | ${escapePipes(c.name)} | \`${c.file}\` |`
      );
    }
  }

  lines.push(
    '',
    `### Flaky (pasó tras retry — verde en CI, señal de intervensión)`,
    ''
  );
  if (!flaky.length) {
    lines.push('_Ninguno en la ventana._');
  } else {
    lines.push('| Test | Fichero | Corridas con retry |');
    lines.push('| --- | --- | --- |');
    for (const f of flaky) {
      lines.push(`| ${escapePipes(f.name)} | \`${f.file}\` | ${f.flakyRuns} |`);
    }
  }

  lines.push('', '### Cross-run flaky (mismo SHA, outcomes flippantes)', '');
  if (!crossRunFlaky.length) {
    lines.push(
      '_Ninguno: ningún test cambió de outcome dentro del mismo SHA._'
    );
  } else {
    lines.push('| Test | Fichero | SHA (pass/fail) |');
    lines.push('| --- | --- | --- |');
    for (const f of crossRunFlaky) {
      const shas = f.crossRunFlaky
        .map((c) => `${c.sha.slice(0, 7)} (${c.passed}/${c.failed})`)
        .join(', ');
      lines.push(`| ${escapePipes(f.name)} | \`${f.file}\` | ${shas} |`);
    }
  }

  lines.push(
    '',
    `### Failure-rate policy (≥${FAILURE_RATE_MIN_FAILURES} fallos en los últimos ${FAILURE_RATE_WINDOW} runs)`,
    ''
  );
  if (!failureRateFlaky.length) {
    lines.push('_Ninguno por debajo de la política de failure-rate._');
  } else {
    lines.push('| Test | Fichero | Fallos últimos 5 |');
    lines.push('| --- | --- | --- |');
    for (const f of failureRateFlaky) {
      lines.push(
        `| ${escapePipes(f.name)} | \`${f.file}\` | ${f.recentFailures}/${FAILURE_RATE_WINDOW} |`
      );
    }
  }

  if (proposals) {
    lines.push(
      '',
      '### Propuestas de cuarentena (PR bot — requiere merge humano)',
      ''
    );
    if (!proposals.additions.length) {
      lines.push('_Sin propuestas de alta._');
    } else {
      lines.push('| Test | Fichero | Motivo |');
      lines.push('| --- | --- | --- |');
      for (const p of proposals.additions) {
        lines.push(
          `| ${escapePipes(p.test)} | \`${p.file}\` | ${escapePipes(p.reason)} |`
        );
      }
    }
    if (proposals.blockedProtected.length) {
      lines.push('');
      lines.push(
        `> **Protected paths (no cuarentenables):** ${proposals.blockedProtected.length} test(s) omitido(s) de la propuesta ` +
          `(${proposals.blockedProtected.map((p) => `\`${p.file}\``).join(', ')}).`
      );
    }
    lines.push(
      '',
      '### Propuestas de restauración (PR bot — requiere merge humano)',
      ''
    );
    if (!proposals.removals.length) {
      lines.push('_Sin propuestas de retirada._');
    } else {
      lines.push('| Test | Fichero | Runs consecutivos en verde |');
      lines.push('| --- | --- | --- |');
      for (const p of proposals.removals) {
        lines.push(
          `| ${escapePipes(p.test)} | \`${p.file}\` | ${p.consecutivePasses} |`
        );
      }
    }
  }

  lines.push(
    '',
    '### Insufficient data (no se marcan: <' + MIN_RUNS + ' ejecuciones)',
    ''
  );
  if (!insufficient.length) {
    lines.push('_Todos los tests observados tienen datos suficientes._');
  } else {
    lines.push(
      `**${insufficient.length} test(s)** con menos de ${MIN_RUNS} ejecuciones — se listan, no se marcan.`
    );
    lines.push('');
    lines.push('| Ejecuciones | Pass-rate | Test |');
    lines.push('| --- | --- | --- |');
    for (const t of insufficient.slice(0, 25)) {
      lines.push(
        `| ${t.runs} | ${(t.passRate * 100).toFixed(1)}% | ${escapePipes(t.name)} |`
      );
    }
    if (insufficient.length > 25)
      lines.push(`_… y ${insufficient.length - 25} más._`);
  }

  lines.push(
    '',
    '### Share de cuarentena',
    '',
    `${quarantineCount}/${totalTests} = ${(share * 100).toFixed(2)}% (objetivo <${(QUARANTINE_SHARE_MAX * 100).toFixed(0)}%).`,
    ''
  );
  if (shareAlert) {
    lines.push(
      `> **Alerta de triaje (advisory):** el share de cuarentena alcanzó ${(share * 100).toFixed(2)}%. ` +
        'Requiere triaje. Esto NO bloquea el merge: `ci-complete` y el merge gate no se ven afectados.'
    );
  } else {
    lines.push('Sin alerta: share por debajo del objetivo.');
  }

  lines.push(
    '',
    '### Restauración (solo PR humano)',
    '',
    'Los tests en `.github/flaky-quarantine.yml` con pass-rate ≥' +
      `${Math.round(PASS_RATE_MIN * 100)}%` +
      ' en la ventana son candidatos a restaurar. Esta métrica NO edita la lista: ' +
      'borrar una entrada es siempre un PR humano.'
  );

  return lines.join('\n');
}

function escapePipes(value) {
  return String(value).replace(/\|/g, '\\|');
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const windowDays = args.windowDays || WINDOW_DAYS;

  const junitFiles = collectRunDirs(args.dataDir);
  if (!junitFiles.length) {
    console.error(
      `::error::no se encontró ningún reports/junit.xml bajo ${args.dataDir} — ` +
        'la métrica no puede calcularse (preferible a reportar "todo verde").'
    );
    process.exit(1);
  }

  // Índice de evidencia de retry por artifact JUnit (mismo directorio).
  const retryEvidenceByJUnit = new Map();
  for (const junitFile of junitFiles) {
    const retryFile = path.join(path.dirname(junitFile), 'flaky-retries.json');
    if (fs.existsSync(retryFile)) {
      try {
        retryEvidenceByJUnit.set(junitFile, readRetryEvidence(retryFile));
      } catch (error) {
        console.log(
          `::warning::retry evidence ilegible (${retryFile}): ${error.message}`
        );
      }
    }
  }

  const shaByJUnit = new Map();
  for (const junitFile of junitFiles) {
    const sha = readRunSha(junitFile);
    if (sha) shaByJUnit.set(junitFile, sha);
  }

  const result = aggregate(junitFiles, retryEvidenceByJUnit, {
    shaByJUnit,
    defaultSha: args.sha,
    failureRateWindow: args.failureRateWindow,
    failureRateMinFailures: args.failureRateMinFailures,
  });

  let quarantineEntries = [];
  if (fs.existsSync(args.quarantine)) {
    try {
      quarantineEntries = parseQuarantine(
        fs.readFileSync(args.quarantine, 'utf8')
      );
    } catch (error) {
      console.log(
        `::warning::quarantine ilegible (${args.quarantine}): ${error.message}`
      );
    }
  }

  const today = args.today || new Date().toISOString().slice(0, 10);
  const proposals = buildProposals({
    result,
    quarantineEntries,
    today,
    consecutiveRuns: args.consecutiveRuns,
  });

  const quarantineCount = countQuarantine(args.quarantine);
  const markdown = renderMarkdown(
    result,
    quarantineCount,
    windowDays,
    proposals
  );

  console.log(markdown);

  if (args.jsonOut) {
    fs.writeFileSync(
      args.jsonOut,
      JSON.stringify(
        {
          windowDays,
          minRuns: MIN_RUNS,
          passRateMin: PASS_RATE_MIN,
          quarantineCount,
          ...result,
          proposals: {
            additions: proposals.additions,
            removals: proposals.removals,
            blockedProtected: proposals.blockedProtected,
          },
        },
        null,
        2
      )
    );
    console.log(`\nMétrica escrita en ${args.jsonOut}`);
  }

  if (args.proposalsOut) {
    fs.writeFileSync(
      args.proposalsOut,
      JSON.stringify(
        {
          today,
          additions: proposals.additions,
          removals: proposals.removals,
          blockedProtected: proposals.blockedProtected,
        },
        null,
        2
      )
    );
    console.log(`\nPropuestas escritas en ${args.proposalsOut}`);
  }

  // Auto-quarantine / auto-restore = PROPUESTA en rama de bot (PR con merge
  // humano). Sin `--apply-proposals` este script NUNCA escribe la lista.
  if (
    args.applyProposals &&
    (proposals.additions.length > 0 || proposals.removals.length > 0)
  ) {
    const original = fs.readFileSync(args.quarantine, 'utf8');
    const next = rewriteQuarantine(
      original,
      proposals.additions,
      proposals.removals
    );
    if (next !== original) {
      fs.writeFileSync(args.quarantine, next);
      console.log(
        `\nPropuestas aplicadas a ${args.quarantine} (rama de bot; requiere PR + merge humano).`
      );
    }
  }

  // Los candidatos y la alerta de share son ADVISORY: exit 0 siempre que la
  // métrica se haya calculado (spec `ci-flaky-quarantine`).
  process.exit(0);
}

if (process.argv[1] && process.argv[1].endsWith('flaky-metric.mjs')) {
  main();
}
