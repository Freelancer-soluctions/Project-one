#!/usr/bin/env node

/**
 * Trend scoreboard de mutation testing (change `ci-mutation-trend`). ADVISORY:
 * informativo, nunca merge gate.
 *
 * Genera, a partir del reporte Stryker (`mutation.json`):
 *  - `trend-history.json`: historial append-only de scores (retención 14-30d);
 *  - `badge.svg` + `badge.json`: badge local (sin dashboard de pago);
 *  - `index.html`: scoreboard HTML con score actual, historial y waivers;
 *  - `trend-summary.md`: resumen para `$GITHUB_STEP_SUMMARY`.
 *
 * Uso:
 *   node scripts/ci/mutation-trend.mjs record [--report <path>]
 *     [--history <path>] [--out-dir <dir>] [--baseline <path>]
 *     [--commit <sha>] [--run-id <id>] [--ref <ref>] [--verdict <verdict>]
 *     [--retention-days <14-30>] [--now <iso>] [--github-summary]
 *   node scripts/ci/mutation-trend.mjs verify
 *
 * Exit codes: 0 OK / verify PASS; 1 error de datos/IO / verify FAIL; 2 uso.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { computeMutationScore } from './mutation-baseline.mjs';
import { countWaivers } from './mutation-waivers.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const WORKFLOW_PATH = '.github/workflows/coverage-mutation-nightly.yml';
const RELEASE_WORKFLOW_PATH = '.github/workflows/mutation-waivers-release.yml';
const TREND_SCRIPT_PATH = 'scripts/ci/mutation-trend.mjs';
const WAIVERS_SCRIPT_PATH = 'scripts/ci/mutation-waivers.mjs';
const DOC_PATH = 'docs/ci-cd/mutation-trend.md';
const TRACEABILITY_PATH = 'docs/traceability/ci-mutation-trend.md';
const PIPELINE_PATH = 'docs/ci-cd/ci-cd-pipeline-empresarial.md';

export const MIN_RETENTION_DAYS = 14;
export const MAX_RETENTION_DAYS = 30;
export const DEFAULT_RETENTION_DAYS = 30;
export const DEFAULT_REPORT = 'reports/mutation/mutation.json';
export const DEFAULT_HISTORY = 'reports/mutation/trend-history.json';
export const DEFAULT_OUT_DIR = 'reports/mutation';
export const BADGE_SVG = 'badge.svg';
export const BADGE_JSON = 'badge.json';
export const TREND_HTML = 'index.html';
export const TREND_SUMMARY = 'trend-summary.md';
export const PIPELINE_MARK = 'ci-mutation-trend [ADVISORY] (exists)';

class CliError extends Error {
  constructor(message, exitCode = 2) {
    super(message);
    this.exitCode = exitCode;
  }
}

function normalizeNow(now) {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`fecha inválida: ${String(now)}`);
  }
  return date;
}

export function formatScore(score) {
  return typeof score === 'number' && Number.isFinite(score)
    ? `${score}%`
    : 'n/a';
}

export function badgeColor(score, thresholds = {}) {
  const high = Number.isFinite(thresholds?.high) ? thresholds.high : 80;
  const low = Number.isFinite(thresholds?.low) ? thresholds.low : 60;
  if (typeof score !== 'number' || !Number.isFinite(score)) return '#9f9f9f';
  if (score >= high) return '#4c1';
  if (score >= low) return '#dfb317';
  return '#e05d44';
}

function xmlEscape(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/** Badge SVG local y determinista (sin servicios de terceros). */
export function renderBadgeSvg({ score, thresholds = {} } = {}) {
  const label = 'mutation score';
  const message = formatScore(score);
  const color = badgeColor(score, thresholds);
  const labelWidth = Math.max(82, label.length * 7 + 18);
  const messageWidth = Math.max(56, message.length * 7 + 18);
  const totalWidth = labelWidth + messageWidth;
  const aria = xmlEscape(`${label}: ${message}`);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="20" role="img" aria-label="${aria}">`,
    `<title>${aria}</title>`,
    `<rect width="${totalWidth}" height="20" rx="3" fill="#555"/>`,
    `<rect x="${labelWidth}" width="${messageWidth}" height="20" rx="3" fill="${color}"/>`,
    `<g fill="#fff" text-anchor="middle" font-family="DejaVu Sans,Verdana,Geneva,sans-serif" font-size="11">`,
    `<text x="${labelWidth / 2}" y="14">${xmlEscape(label)}</text>`,
    `<text x="${labelWidth + messageWidth / 2}" y="14">${xmlEscape(message)}</text>`,
    '</g>',
    '</svg>',
    '',
  ].join('\n');
}

export function buildBadgeJson({
  score,
  thresholds = {},
  generatedAt = new Date().toISOString(),
}) {
  return {
    schemaVersion: 1,
    label: 'mutation score',
    message: formatScore(score),
    color: badgeColor(score, thresholds),
    score: typeof score === 'number' ? score : null,
    thresholds,
    generatedAt,
  };
}

export function loadTrendHistory(historyPath) {
  if (!fs.existsSync(historyPath)) {
    return { version: 1, kind: 'mutation-trend-history', entries: [] };
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(historyPath, 'utf8'));
  } catch (error) {
    throw new Error(
      `trend history is unreadable at ${historyPath}: ${error.message}`
    );
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed) ||
    parsed.version !== 1 ||
    !Array.isArray(parsed.entries)
  ) {
    throw new Error(
      `trend history is corrupt at ${historyPath}: expected version 1 and entries array`
    );
  }
  return parsed;
}

/**
 * Añade una entrada y poda las anteriores al límite de retención (14-30d).
 * Un `recordedAt` inválido en el historial existente es corrupción (fail-closed).
 */
export function appendTrendEntry(
  history,
  entry,
  { retentionDays = DEFAULT_RETENTION_DAYS, now = new Date() } = {}
) {
  if (
    !Number.isInteger(retentionDays) ||
    retentionDays < MIN_RETENTION_DAYS ||
    retentionDays > MAX_RETENTION_DAYS
  ) {
    throw new Error(
      `retentionDays must be an integer between ${MIN_RETENTION_DAYS} and ${MAX_RETENTION_DAYS}`
    );
  }
  const current = normalizeNow(now);
  const cutoff = current.getTime() - retentionDays * 86_400_000;
  const existing = Array.isArray(history?.entries) ? history.entries : [];
  const kept = [];
  for (const oldEntry of existing) {
    const timestamp = Date.parse(oldEntry?.recordedAt);
    if (Number.isNaN(timestamp)) {
      throw new Error(
        `trend history entry has invalid recordedAt: ${String(oldEntry?.recordedAt)}`
      );
    }
    if (timestamp >= cutoff) kept.push(oldEntry);
  }
  const entries = [...kept, entry].sort((a, b) => {
    const delta = Date.parse(a.recordedAt) - Date.parse(b.recordedAt);
    if (delta !== 0) return delta;
    return String(a.runId ?? '').localeCompare(String(b.runId ?? ''));
  });
  return {
    version: 1,
    kind: 'mutation-trend-history',
    updatedAt: current.toISOString(),
    retentionDays,
    entries,
  };
}

export function buildTrendEntry({
  result,
  thresholds = {},
  commit = '',
  runId = '',
  ref = '',
  verdict = 'unknown',
  waivers = null,
  now = new Date().toISOString(),
}) {
  return {
    recordedAt: normalizeNow(now).toISOString(),
    commit: String(commit ?? ''),
    runId: String(runId ?? ''),
    ref: String(ref ?? ''),
    score: typeof result?.score === 'number' ? result.score : null,
    detected: result?.detected ?? 0,
    undetected: result?.undetected ?? 0,
    mutantCount: result?.total ?? 0,
    thresholds,
    verdict: String(verdict ?? 'unknown'),
    waiverCount: waivers?.total ?? 0,
    waiverViolations: waivers?.invalid ?? 0,
    badgeMessage: formatScore(result?.score),
    badgeColor: badgeColor(result?.score, thresholds),
  };
}

function htmlEscape(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Scoreboard HTML local: score actual + historial + waivers. */
export function renderTrendHtml({ history, entry, generatedAt }) {
  const rows = [...(history?.entries ?? [])]
    .reverse()
    .map(
      (item) => `<tr>
        <td>${htmlEscape(item.recordedAt)}</td>
        <td><code>${htmlEscape(item.commit || 'n/a')}</code></td>
        <td>${htmlEscape(item.ref || 'n/a')}</td>
        <td><strong>${htmlEscape(formatScore(item.score))}</strong></td>
        <td>${htmlEscape(item.verdict || 'unknown')}</td>
        <td>${htmlEscape(item.waiverCount ?? 0)}</td>
      </tr>`
    )
    .join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mutation testing trend</title>
<style>
body { font-family: system-ui, sans-serif; margin: 2rem; color: #222; }
table { border-collapse: collapse; width: 100%; margin-top: 1rem; }
th, td { border: 1px solid #ddd; padding: .4rem .6rem; text-align: left; }
th { background: #f4f4f4; }
.badge { margin: .75rem 0; }
</style>
</head>
<body>
<!-- mutation-trend-report -->
<h1>Mutation testing trend</h1>
<p>Advisory scoreboard for critical-path mutation testing. Not a merge gate.</p>
<div class="badge"><img src="${BADGE_SVG}" alt="Mutation score badge"></div>
<ul>
  <li><strong>Current score:</strong> ${htmlEscape(formatScore(entry?.score))}</li>
  <li><strong>Verdict:</strong> ${htmlEscape(entry?.verdict ?? 'unknown')}</li>
  <li><strong>Baseline threshold:</strong> high ${htmlEscape(entry?.thresholds?.high ?? 'n/a')} / low ${htmlEscape(entry?.thresholds?.low ?? 'n/a')}</li>
  <li><strong>Waivers:</strong> ${htmlEscape(entry?.waiverCount ?? 0)} (violations: ${htmlEscape(entry?.waiverViolations ?? 0)})</li>
  <li><strong>Commit:</strong> <code>${htmlEscape(entry?.commit || 'n/a')}</code></li>
  <li><strong>Generated:</strong> ${htmlEscape(generatedAt)}</li>
  <li><strong>Links:</strong> <a href="mutation.json">JSON report</a> · <a href="trend-history.json">trend history</a> · <a href="${BADGE_SVG}">badge</a></li>
</ul>
<h2>Score history (${htmlEscape(history?.entries?.length ?? 0)})</h2>
<table>
<thead><tr><th>Recorded at</th><th>Commit</th><th>Ref</th><th>Score</th><th>Verdict</th><th>Waivers</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>
</body>
</html>
`;
}

export function renderTrendSummary({ history, entry }) {
  const lines = [
    '## Mutation trend (advisory)',
    '',
    `- **Current score:** ${formatScore(entry?.score)} (${entry?.detected ?? 0} detected, ${entry?.undetected ?? 0} undetected)`,
    `- **Verdict:** ${entry?.verdict ?? 'unknown'}`,
    `- **Badge:** \`${BADGE_SVG}\` (${entry?.badgeMessage ?? 'n/a'})`,
    `- **HTML scoreboard:** \`${TREND_HTML}\``,
    `- **Waivers:** ${entry?.waiverCount ?? 0} (violations missing reason: ${entry?.waiverViolations ?? 0})`,
    `- **History entries retained:** ${history?.entries?.length ?? 0} (retention ${history?.retentionDays ?? DEFAULT_RETENTION_DAYS}d)`,
  ];
  if ((entry?.waiverViolations ?? 0) > 0) {
    lines.push(
      '- **Waiver policy violation:** at least one `Stryker disable` comment has no reason; the release waiver workflow fails closed.'
    );
  }
  lines.push(
    `- **Artifact:** local \`badge.svg\` + \`trend-history.json\` + \`${TREND_HTML}\` (retained 14-30 days; no paid dashboard).`
  );
  return `${lines.join('\n')}\n`;
}

function resolveFromRoot(root, filePath) {
  return path.isAbsolute(filePath) ? filePath : path.resolve(root, filePath);
}

function writeText(filePath, contents) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents);
}

/**
 * Punto de entrada testeable: lee el reporte Stryker, añade la entrada al
 * historial, escribe badge/HTML/resumen y devuelve las rutas generadas.
 */
export function recordTrend({
  root = ROOT,
  reportPath = DEFAULT_REPORT,
  historyPath = DEFAULT_HISTORY,
  outDir = DEFAULT_OUT_DIR,
  baselinePath = '.config/stryker-baseline.json',
  commit = '',
  runId = '',
  ref = '',
  verdict = 'unknown',
  retentionDays = DEFAULT_RETENTION_DAYS,
  now = new Date().toISOString(),
  scanWaivers = true,
  waivers = null,
} = {}) {
  if (
    !Number.isInteger(retentionDays) ||
    retentionDays < MIN_RETENTION_DAYS ||
    retentionDays > MAX_RETENTION_DAYS
  ) {
    throw new Error(
      `retentionDays must be an integer between ${MIN_RETENTION_DAYS} and ${MAX_RETENTION_DAYS}`
    );
  }
  const absReport = resolveFromRoot(root, reportPath);
  if (!fs.existsSync(absReport)) {
    throw new Error(
      `mutation report missing at ${absReport}: trend report not generated (not a regression)`
    );
  }
  let report;
  try {
    report = JSON.parse(fs.readFileSync(absReport, 'utf8'));
  } catch (error) {
    throw new Error(
      `cannot parse mutation report ${absReport}: ${error.message}`
    );
  }
  const result = computeMutationScore(report);

  let thresholds = report.thresholds;
  const absBaseline = resolveFromRoot(root, baselinePath);
  if (!thresholds && fs.existsSync(absBaseline)) {
    try {
      thresholds = JSON.parse(fs.readFileSync(absBaseline, 'utf8'))?.thresholds;
    } catch {
      thresholds = null;
    }
  }
  thresholds = {
    high: Number.isFinite(thresholds?.high) ? thresholds.high : 80,
    low: Number.isFinite(thresholds?.low) ? thresholds.low : 60,
    ...(thresholds && 'break' in thresholds ? { break: thresholds.break } : {}),
  };

  const current = normalizeNow(now);
  const waiverReport =
    waivers ??
    (scanWaivers
      ? countWaivers({
          root,
          release: ref || commit || 'nightly',
          now: current.toISOString(),
        })
      : null);
  const absOutDir = resolveFromRoot(root, outDir);
  const absHistory = resolveFromRoot(root, historyPath);
  const previous = loadTrendHistory(absHistory);
  const entry = buildTrendEntry({
    result,
    thresholds,
    commit,
    runId,
    ref,
    verdict,
    waivers: waiverReport,
    now: current.toISOString(),
  });
  const history = appendTrendEntry(previous, entry, {
    retentionDays,
    now: current,
  });
  const badgeSvg = renderBadgeSvg({ score: result.score, thresholds });
  const badgeJson = buildBadgeJson({
    score: result.score,
    thresholds,
    generatedAt: current.toISOString(),
  });
  const html = renderTrendHtml({
    history,
    entry,
    generatedAt: current.toISOString(),
  });
  const summary = renderTrendSummary({ history, entry });

  const badgeSvgPath = path.join(absOutDir, BADGE_SVG);
  const badgeJsonPath = path.join(absOutDir, BADGE_JSON);
  const htmlPath = path.join(absOutDir, TREND_HTML);
  const summaryPath = path.join(absOutDir, TREND_SUMMARY);
  writeText(absHistory, `${JSON.stringify(history, null, 2)}\n`);
  writeText(badgeSvgPath, badgeSvg);
  writeText(badgeJsonPath, `${JSON.stringify(badgeJson, null, 2)}\n`);
  writeText(htmlPath, html);
  writeText(summaryPath, summary);

  return {
    history,
    entry,
    waiverReport,
    badgeSvg,
    badgeJson,
    html,
    summary,
    historyPath: absHistory,
    badgeSvgPath,
    badgeJsonPath,
    htmlPath,
    summaryPath,
  };
}

/** Verificación offline fail-closed del change (workflow, scripts, docs). */
export function verifyMutationTrend({ root = ROOT } = {}) {
  const read = (relative) => {
    const file = path.resolve(root, relative);
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  };
  const checks = [];
  const add = (name, ok, detail = '') =>
    checks.push({ name, ok: Boolean(ok), detail });

  const workflow = read(WORKFLOW_PATH);
  const workflowText = workflow ?? '';
  const releaseWorkflow = read(RELEASE_WORKFLOW_PATH);
  const releaseText = releaseWorkflow ?? '';
  const trendScript = read(TREND_SCRIPT_PATH) ?? '';
  const waiverScript = read(WAIVERS_SCRIPT_PATH) ?? '';
  const doc = read(DOC_PATH) ?? '';
  const traceability = read(TRACEABILITY_PATH) ?? '';
  const pipeline = read(PIPELINE_PATH) ?? '';
  const compactWorkflow = workflowText.replace(/\s+/g, ' ');

  add('nightly workflow exists', workflow !== null, WORKFLOW_PATH);
  add(
    'report step generates HTML + JSON + badge',
    compactWorkflow.includes('scripts/ci/mutation-trend.mjs record') &&
      trendScript.includes('renderTrendHtml') &&
      trendScript.includes('renderBadgeSvg') &&
      trendScript.includes('badge.svg') &&
      trendScript.includes('badge.json') &&
      trendScript.includes('index.html') &&
      trendScript.includes('trend-history.json'),
    'mutation-trend.mjs record'
  );
  add(
    'trend history is appended and synced across runs',
    trendScript.includes('appendTrendEntry') &&
      trendScript.includes('loadTrendHistory') &&
      workflowText.includes('reports/mutation/trend-history.json') &&
      workflowText.includes('mutation-trend-') &&
      workflowText.includes(
        'uses: actions/cache/restore@caa296126883cff596d87d8935842f9db880ef25'
      ) &&
      workflowText.includes(
        'uses: actions/cache/save@caa296126883cff596d87d8935842f9db880ef25'
      ),
    'append-only history + cache'
  );
  add(
    'trend artifact retention configured within 14-30 days',
    workflowText.includes('name: mutation-trend') &&
      workflowText.includes('retention-days: 30') &&
      (() => {
        const values = [
          ...workflowText.matchAll(/retention-days:\s*(\d+)/g),
        ].map((match) => Number(match[1]));
        return (
          values.length > 0 &&
          values.every(
            (value) =>
              value >= MIN_RETENTION_DAYS && value <= MAX_RETENTION_DAYS
          )
        );
      })(),
    'artifact retention 14-30d'
  );
  add(
    'release workflow counts waivers on release event',
    releaseWorkflow !== null &&
      /release:[\s\S]*?types:\s*\[\s*published\s*\]/.test(releaseText) &&
      releaseText.includes('scripts/ci/mutation-waivers.mjs') &&
      releaseText.includes('--release') &&
      releaseText.includes('name: mutation-waivers') &&
      releaseText.includes('retention-days: 30'),
    RELEASE_WORKFLOW_PATH
  );
  add(
    'waiver script counts Stryker disable comments with reasons fail-closed',
    waiverScript.includes('Stryker disable') &&
      waiverScript.includes('reason') &&
      waiverScript.includes('violations') &&
      waiverScript.includes('ok: violations.length === 0') &&
      waiverScript.includes('countWaivers'),
    WAIVERS_SCRIPT_PATH
  );
  add(
    'badge is published as local artifact (no paid dashboard)',
    workflowText.includes('name: mutation-trend') &&
      workflowText.includes('reports/mutation/badge.svg') &&
      trendScript.includes('renderBadgeSvg') &&
      trendScript.includes('badgeColor'),
    'local badge artifact'
  );
  add(
    'doc exists with pending staging validation',
    doc.includes('badge') &&
      doc.includes('HTML') &&
      doc.includes('waiver') &&
      doc.includes('retention') &&
      doc.includes('pendiente'),
    DOC_PATH
  );
  add(
    'traceability exists',
    traceability.includes('ci-mutation-trend') &&
      traceability.includes('scripts/ci/mutation-trend.mjs') &&
      traceability.includes('scripts/ci/mutation-trend.test.mjs') &&
      traceability.includes('scripts/ci/mutation-waivers.mjs') &&
      traceability.includes('scripts/ci/mutation-waivers.test.mjs'),
    TRACEABILITY_PATH
  );
  add(
    'pipeline marker present',
    pipeline.includes(PIPELINE_MARK),
    PIPELINE_PATH
  );

  const failures = checks.filter((check) => !check.ok);
  return {
    kind: 'ci-mutation-trend-verify',
    ok: failures.length === 0,
    checks,
    failures: failures.map((check) => check.name),
  };
}

function parseArgs(argv, { values = [], booleans = [] } = {}) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const eq = arg.indexOf('=');
    const name = eq >= 0 ? arg.slice(0, eq) : arg;
    const inline = eq >= 0 ? arg.slice(eq + 1) : undefined;
    if (booleans.includes(name)) {
      if (inline !== undefined) {
        throw new CliError(`${name} does not take a value`);
      }
      options[name.slice(2)] = true;
      continue;
    }
    if (!values.includes(name)) throw new CliError(`unknown option: ${arg}`);
    const value = inline !== undefined ? inline : argv[++index];
    if (value === undefined || value === '') {
      throw new CliError(`missing value for ${name}`);
    }
    options[name.slice(2)] = value;
  }
  return options;
}

function commandRecord(argv) {
  const options = parseArgs(argv, {
    values: [
      '--report',
      '--history',
      '--out-dir',
      '--baseline',
      '--commit',
      '--run-id',
      '--ref',
      '--verdict',
      '--retention-days',
      '--now',
    ],
    booleans: ['--github-summary'],
  });
  const retentionDays =
    options['retention-days'] === undefined
      ? DEFAULT_RETENTION_DAYS
      : Number(options['retention-days']);
  const result = recordTrend({
    reportPath: options.report || resolveFromRoot(ROOT, DEFAULT_REPORT),
    historyPath: options.history || resolveFromRoot(ROOT, DEFAULT_HISTORY),
    outDir: options['out-dir'] || resolveFromRoot(ROOT, DEFAULT_OUT_DIR),
    baselinePath:
      options.baseline ||
      resolveFromRoot(ROOT, '.config/stryker-baseline.json'),
    commit: options.commit || process.env.GITHUB_SHA || '',
    runId: options['run-id'] || process.env.GITHUB_RUN_ID || '',
    ref: options.ref || process.env.GITHUB_REF_NAME || '',
    verdict: options.verdict || 'unknown',
    retentionDays,
    now: options.now || new Date().toISOString(),
  });
  if (options['github-summary'] && process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, result.summary);
  }
  console.log(result.summary);
  console.log(
    `Mutation trend report written: ${result.htmlPath} (badge: ${result.badgeSvgPath})`
  );
}

function commandVerify(argv) {
  parseArgs(argv, {});
  const result = verifyMutationTrend();
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) {
    console.error(`Mutation trend verify FAIL: ${result.failures.join(', ')}`);
    process.exitCode = 1;
    return;
  }
  console.log('Mutation trend verify PASS');
  process.exitCode = 0;
}

function main() {
  const [command, ...rest] = process.argv.slice(2);
  try {
    if (command === 'record') commandRecord(rest);
    else if (command === 'verify') commandVerify(rest);
    else {
      throw new CliError(
        'Usage: node scripts/ci/mutation-trend.mjs <record|verify> [options]'
      );
    }
  } catch (error) {
    const exitCode = error instanceof CliError ? error.exitCode : 1;
    console.error(
      error instanceof CliError ? error.message : `❌ ${error.message}`
    );
    process.exitCode = exitCode;
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
