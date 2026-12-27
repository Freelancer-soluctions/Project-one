#!/usr/bin/env node

/**
 * Mutation-testing baseline gate.
 *
 * Mutation testing is expensive, so it runs on a nightly cadence (never per PR).
 * The blocking condition is a regression against the versioned
 * `stryker-baseline.json`, not an absolute score: the first run has no known
 * baseline and must only record one.
 *
 * Lifecycle of the baseline:
 *   - missing file or `status: "unrecorded"` -> record the measured score in a
 *     proposed baseline file and exit 0 (advisory first run).
 *   - unreadable/corrupt file -> fail with a distinct "baseline corrupt"
 *     verdict. This is neither a regression nor a tool failure.
 *   - report missing -> fail with a distinct "tool did not produce a report"
 *     verdict. A broken tool is not a regression (task 6.2).
 *   - score below baseline (beyond tolerance) -> fail, listing survivors by
 *     name so the regression is actionable.
 *   - score definition changed (thresholds, coverageAnalysis, scope or
 *     excluded mutators) -> fail with a distinct `re-record` verdict and write
 *     a proposed baseline so a human re-records it through a reviewed PR
 *     (ADR-005, task 1.12).
 *
 * Alerting (task 1.9) distinguishes score-drop from tool-failure and baseline
 * re-record: each verdict maps to a distinct channel/label and the survivors
 * are triaged with the owner from `.coverage-critical-paths.json`.
 *
 * The workflow never commits the proposed baseline: it uploads it as an
 * artifact so a human opens the PR (required signatures + review).
 *
 * Usage:
 *   node scripts/ci/mutation-baseline.mjs [--report <path>] [--baseline <path>]
 *     [--update <path>] [--summary <path>] [--tolerance <pp>] [--config <path>]
 *     [--alert <path>] [--alert-md <path>] [--github-output <path>]
 *
 * Exit codes:
 *   0  recorded, or score did not regress
 *   1  regression, corrupt baseline, missing report, re-record, or no mutants
 *   2  usage error
 */
import crypto from 'node:crypto';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const DETECTED = new Set(['Killed', 'Timeout']);
const UNDETECTED = new Set(['Survived', 'NoCoverage']);
const IGNORED = new Set(['Ignored', 'Pending']);
const DEFAULT_OWNER = '@Freelancer-soluctions/backend-team';

export const ALERT_CHANNELS = {
  'score-drop': {
    kind: 'score-drop',
    channel: 'mutation-score-drop',
    label: 'mutation-score-drop',
    owner: 'platform-team',
    description: 'Mutation score regression against the recorded baseline',
  },
  'tool-failure': {
    kind: 'tool-failure',
    channel: 'mutation-tool-failure',
    label: 'mutation-tool-failure',
    owner: 'platform-team',
    description: 'Mutation tooling failed or produced no usable report',
  },
  'baseline-rerecord': {
    kind: 'baseline-rerecord',
    channel: 'mutation-baseline-rerecord',
    label: 'mutation-baseline-rerecord',
    owner: 'platform-team',
    description:
      'Mutation score definition changed; baseline re-record required',
  },
};

function round(value) {
  return Math.round(value * 100) / 100;
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonicalize(value[key])])
    );
  }
  return value;
}

/**
 * Hash determinista de la definición del score (ADR-005): thresholds,
 * `coverageAnalysis`, scope mutado y mutadores excluidos. Un cambio en
 * cualquiera exige re-grabar el baseline mediante PR revisado.
 */
export function computeScoreDefinition({ config, thresholds } = {}) {
  const normalized = canonicalize({
    thresholds: config?.thresholds ?? thresholds ?? null,
    coverageAnalysis: config?.coverageAnalysis ?? null,
    mutate: Array.isArray(config?.mutate)
      ? [...config.mutate].map(String).sort()
      : [],
    mutator: {
      excludedMutations: Array.isArray(config?.mutator?.excludedMutations)
        ? [...config.mutator.excludedMutations].map(String).sort()
        : [],
    },
    testRunner: config?.testRunner ?? null,
    vitest: {
      configFile: config?.vitest?.configFile ?? null,
      related: config?.vitest?.related ?? null,
    },
  });
  const hash = crypto
    .createHash('sha256')
    .update(JSON.stringify(normalized))
    .digest('hex');
  return { hash, ...normalized };
}

/**
 * Extract score and named survivors from a Stryker JSON report.
 * Mutants in CompileError/RuntimeError are counted separately: they signal a
 * broken toolchain, not a weak assertion.
 */
export function computeMutationScore(report) {
  const mutants = [];
  const errored = [];
  for (const [file, entry] of Object.entries(report?.files ?? {})) {
    for (const mutant of entry?.mutants ?? []) {
      const status = mutant.status;
      if (IGNORED.has(status)) continue;
      const location = mutant.location?.start ?? {};
      const record = {
        id: mutant.id,
        file,
        line: location.line ?? 0,
        column: location.column ?? 0,
        mutatorName: mutant.mutatorName ?? 'unknown',
        status,
        replacement: mutant.replacement ?? null,
      };
      if (DETECTED.has(status) || UNDETECTED.has(status)) mutants.push(record);
      else errored.push(record);
    }
  }

  const detected = mutants.filter((m) => DETECTED.has(m.status)).length;
  const undetected = mutants.filter((m) => UNDETECTED.has(m.status)).length;
  const total = detected + undetected;
  return {
    score: total === 0 ? null : round((detected / total) * 100),
    detected,
    undetected,
    total,
    survivors: mutants
      .filter((m) => UNDETECTED.has(m.status))
      .sort(
        (a, b) =>
          a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column
      ),
    errored,
  };
}

/** Decide the verdict without exiting, so the lifecycle is unit-testable. */
export function evaluateMutationBaseline({
  baseline,
  score,
  tolerance = 0.5,
  scoreDefinition,
}) {
  // A missing file reaches this function as null: that is the first-run
  // lifecycle, not corruption. A malformed object is corruption.
  if (baseline === null || baseline === undefined) {
    return { verdict: 'record', reason: 'baseline file does not exist yet' };
  }
  if (typeof baseline !== 'object' || Array.isArray(baseline)) {
    return { verdict: 'corrupt', reason: 'baseline is not a JSON object' };
  }
  if (baseline.version !== 1) {
    return { verdict: 'corrupt', reason: 'baseline.version must be 1' };
  }
  const unrecorded =
    baseline.status === 'unrecorded' ||
    baseline.score === null ||
    baseline.score === undefined;
  if (!unrecorded) {
    if (baseline.status !== 'recorded') {
      return {
        verdict: 'corrupt',
        reason: `baseline.status must be recorded or unrecorded (got ${baseline.status})`,
      };
    }
    if (
      typeof baseline.score !== 'number' ||
      !Number.isFinite(baseline.score)
    ) {
      return {
        verdict: 'corrupt',
        reason: 'baseline.score must be a finite number when recorded',
      };
    }
    if (
      scoreDefinition?.hash &&
      baseline.scoreDefinition?.hash &&
      scoreDefinition.hash !== baseline.scoreDefinition.hash
    ) {
      return {
        verdict: 're-record',
        reason:
          'score definition changed (thresholds/coverageAnalysis/scope/mutators); baseline must be re-recorded via reviewed PR',
      };
    }
  }
  if (typeof score !== 'number' || !Number.isFinite(score)) {
    return { verdict: 'no-mutants', reason: 'the report contained no mutants' };
  }
  if (unrecorded)
    return { verdict: 'record', reason: 'baseline not recorded yet' };
  if (score + tolerance < baseline.score) {
    return {
      verdict: 'regress',
      reason: `score ${score}% is below baseline ${baseline.score}% (tolerance ${tolerance}pp)`,
    };
  }
  if (score > baseline.score) {
    return {
      verdict: 'pass-raise',
      reason: `score ${score}% improved over baseline ${baseline.score}%`,
    };
  }
  return { verdict: 'pass', reason: `score ${score}% matches baseline` };
}

function proposedBaseline({ score, result, thresholds, scoreDefinition }) {
  return {
    version: 1,
    status: 'recorded',
    score,
    detected: result.detected,
    undetected: result.undetected,
    mutantCount: result.total,
    recordedAt: new Date().toISOString().slice(0, 10),
    thresholds: thresholds ?? null,
    ...(scoreDefinition ? { scoreDefinition } : {}),
  };
}

/** Mapa fichero repo-relativo → owner desde el inventario de critical paths. */
export function loadOwnerMap(
  root = ROOT,
  inventoryPath = '.coverage-critical-paths.json'
) {
  const map = new Map();
  let raw;
  try {
    raw = JSON.parse(readFileSync(resolve(root, inventoryPath), 'utf8'));
  } catch {
    return map;
  }
  for (const entry of raw?.paths ?? []) {
    if (
      entry?.workspace !== 'server' ||
      typeof entry.path !== 'string' ||
      !entry.path ||
      typeof entry.owner !== 'string' ||
      !entry.owner
    ) {
      continue;
    }
    map.set(`apps/server/${entry.path.replace(/^\.?\//, '')}`, entry.owner);
  }
  return map;
}

export function ownerForFile(file, ownerMap, fallback = DEFAULT_OWNER) {
  const normalized = String(file ?? '')
    .replaceAll('\\', '/')
    .replace(/^\.\//, '');
  if (ownerMap instanceof Map) {
    if (ownerMap.has(normalized)) return ownerMap.get(normalized);
    const withPrefix = normalized.startsWith('src/')
      ? `apps/server/${normalized}`
      : normalized;
    if (ownerMap.has(withPrefix)) return ownerMap.get(withPrefix);
  } else if (ownerMap && typeof ownerMap === 'object') {
    if (ownerMap[normalized]) return ownerMap[normalized];
    if (ownerMap[`apps/server/${normalized}`]) {
      return ownerMap[`apps/server/${normalized}`];
    }
  }
  return fallback;
}

/** Asigna owner a cada survivor (triage en módulos críticos, task 1.9). */
export function triageSurvivors(
  survivors = [],
  ownerMap = new Map(),
  fallback = DEFAULT_OWNER
) {
  return survivors.map((survivor) => ({
    ...survivor,
    owner: ownerForFile(survivor.file, ownerMap, fallback),
  }));
}

export function classifyMutationAlert(verdict) {
  if (verdict === 'regress')
    return { ...ALERT_CHANNELS['score-drop'], verdict };
  if (verdict === 're-record') {
    return { ...ALERT_CHANNELS['baseline-rerecord'], verdict };
  }
  if (['tool-failure', 'corrupt', 'no-mutants'].includes(verdict)) {
    return { ...ALERT_CHANNELS['tool-failure'], verdict };
  }
  return {
    kind: 'none',
    channel: 'none',
    label: null,
    owner: null,
    description: null,
    verdict,
  };
}

function escapeCell(value) {
  return String(value).replace(/\|/g, '\\|');
}

/** Markdown rendered to both the workflow summary and a committed-artifact. */
export function renderMutationSummary({
  verdict,
  reason,
  result,
  baseline,
  proposed,
  triage = [],
  alert = classifyMutationAlert(verdict),
  scoreDefinition = null,
}) {
  const safeResult = result ?? {
    score: null,
    detected: 0,
    undetected: 0,
    total: 0,
    survivors: [],
    errored: [],
  };
  const lines = ['## Mutation testing (nightly, critical paths)', ''];
  lines.push(`- **Verdict:** ${verdict} — ${reason}`);
  lines.push(
    `- **Score:** ${safeResult.score === null ? 'n/a' : `${safeResult.score}%`} (detected ${safeResult.detected}, undetected ${safeResult.undetected}, errored ${safeResult.errored.length})`
  );
  if (baseline?.score !== null && baseline?.score !== undefined) {
    lines.push(`- **Baseline:** ${baseline.score}%`);
  }
  if (scoreDefinition?.hash) {
    lines.push(
      `- **Score definition:** \`${scoreDefinition.hash.slice(0, 12)}\` (thresholds/coverageAnalysis/scope/mutators)`
    );
  }
  if (alert?.channel && alert.channel !== 'none') {
    lines.push(
      `- **Alert channel:** \`${alert.channel}\` (owner: ${alert.owner})`
    );
  }
  if (proposed) {
    lines.push(
      `- **Proposed baseline:** ${proposed.score}% — open a PR that updates \`stryker-baseline.json\` (never commit it directly to main).`
    );
  }
  if (verdict === 're-record') {
    lines.push(
      '- **Baseline re-record required:** the score definition changed (ADR-005). Review the diff and open a PR updating `stryker-baseline.json` with the proposed baseline artifact.'
    );
  }
  const rows =
    triage.length > 0
      ? triage
      : safeResult.survivors.map((mutant) => ({
          ...mutant,
          owner: 'unassigned',
        }));
  if (rows.length) {
    lines.push('', `### Surviving mutants (${rows.length})`, '');
    lines.push('| File | Location | Mutator | Status | Owner |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const mutant of rows) {
      lines.push(
        `| ${escapeCell(mutant.file)} | ${mutant.line}:${mutant.column} | ${escapeCell(mutant.mutatorName)} | ${mutant.status} | ${escapeCell(mutant.owner ?? 'unassigned')} |`
      );
    }
    const owners = new Map();
    for (const mutant of rows) {
      const owner = mutant.owner ?? 'unassigned';
      const entry = owners.get(owner) ?? { count: 0, files: new Set() };
      entry.count += 1;
      entry.files.add(mutant.file);
      owners.set(owner, entry);
    }
    lines.push('', '### Triage by owner', '');
    lines.push('| Owner | Surviving mutants | Files |');
    lines.push('| --- | --- | --- |');
    for (const [owner, entry] of [...owners.entries()].sort((a, b) =>
      a[0].localeCompare(b[0])
    )) {
      lines.push(
        `| ${escapeCell(owner)} | ${entry.count} | ${escapeCell([...entry.files].sort().join(', '))} |`
      );
    }
  }
  if (safeResult.errored.length) {
    lines.push(
      '',
      `### Mutants not evaluated (${safeResult.errored.length})`,
      ''
    );
    for (const mutant of safeResult.errored.slice(0, 20)) {
      lines.push(
        `- ${mutant.file}:${mutant.line}:${mutant.column} ${mutant.mutatorName} — ${mutant.status}`
      );
    }
  }
  return `${lines.join('\n')}\n`;
}

export function buildAlertRecord({
  verdict,
  reason,
  alert = classifyMutationAlert(verdict),
  triage = [],
  result = null,
  baseline = null,
  proposed = null,
  scoreDefinition = null,
  now = new Date().toISOString(),
}) {
  const owners = [...new Set(triage.map((mutant) => mutant.owner))].sort();
  return {
    version: 1,
    generatedAt: now,
    verdict,
    reason,
    kind: alert.kind,
    channel: alert.channel,
    label: alert.label,
    alertOwner: alert.owner,
    description: alert.description,
    owners: owners.length > 0 ? owners : alert.owner ? [alert.owner] : [],
    score: result && typeof result.score === 'number' ? result.score : null,
    baselineScore:
      baseline && typeof baseline.score === 'number' ? baseline.score : null,
    proposedScore:
      proposed && typeof proposed.score === 'number' ? proposed.score : null,
    scoreDefinitionHash: scoreDefinition?.hash ?? null,
    triage,
  };
}

export function renderAlertMarkdown(record) {
  const lines = [
    `## Mutation testing alert — ${record.channel}`,
    '',
    `- **Verdict:** ${record.verdict} — ${record.reason}`,
    `- **Alert kind:** ${record.kind}`,
    `- **Channel:** \`${record.channel}\``,
    `- **Owner:** ${record.alertOwner ?? 'platform-team'}`,
    `- **Triage owners:** ${record.owners.length ? record.owners.join(', ') : '—'}`,
    `- **Generated:** ${record.generatedAt}`,
  ];
  if (record.score !== null) {
    lines.push(
      `- **Score:** ${record.score}% (baseline ${record.baselineScore ?? 'n/a'}%)`
    );
  }
  if (record.triage.length) {
    lines.push('', '### Survivors to triage (owner)', '');
    lines.push('| Owner | File | Location | Mutator | Status |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const mutant of record.triage) {
      lines.push(
        `| ${escapeCell(mutant.owner)} | ${escapeCell(mutant.file)} | ${mutant.line}:${mutant.column} | ${escapeCell(mutant.mutatorName)} | ${mutant.status} |`
      );
    }
  }
  lines.push('', '### Action', '');
  if (record.kind === 'score-drop') {
    lines.push(
      '- Triage the surviving mutants with their owners and add assertions. The proposed baseline, if any, must go through a reviewed PR.'
    );
  } else if (record.kind === 'tool-failure') {
    lines.push(
      '- This is a tool/setup failure, not a score drop. Check Stryker/runner logs and the dry-run gate.'
    );
  } else if (record.kind === 'baseline-rerecord') {
    lines.push(
      '- The score definition changed (ADR-005). Review the configuration diff and open a PR updating `.config/stryker-baseline.json` from the proposed baseline artifact.'
    );
  } else {
    lines.push('- No action required.');
  }
  return `${lines.join('\n')}\n`;
}

function parseArgs(argv) {
  const options = {
    report: resolve(ROOT, 'reports/mutation/mutation.json'),
    baseline: resolve(ROOT, '.config', 'stryker-baseline.json'),
    update: resolve(ROOT, 'reports/mutation/stryker-baseline.proposed.json'),
    summary: resolve(ROOT, 'reports/mutation/mutation-summary.md'),
    alert: resolve(ROOT, 'reports/mutation/alert.json'),
    alertMd: resolve(ROOT, 'reports/mutation/alert.md'),
    config: resolve(ROOT, '.config/stryker.config.mjs'),
    githubOutput: null,
    tolerance: 0.5,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const read = (name) => {
      if (arg === `--${name}`) return argv[++i];
      if (arg.startsWith(`--${name}=`)) return arg.slice(name.length + 3);
      return undefined;
    };
    const report = read('report');
    const baseline = read('baseline');
    const update = read('update');
    const summary = read('summary');
    const tolerance = read('tolerance');
    const config = read('config');
    const alert = read('alert');
    const alertMd = read('alert-md');
    const githubOutput = read('github-output');
    if (report) options.report = resolve(report);
    else if (baseline) options.baseline = resolve(baseline);
    else if (update) options.update = resolve(update);
    else if (summary) options.summary = resolve(summary);
    else if (tolerance) options.tolerance = Number(tolerance);
    else if (config) options.config = resolve(config);
    else if (alert) options.alert = resolve(alert);
    else if (alertMd) options.alertMd = resolve(alertMd);
    else if (githubOutput) options.githubOutput = resolve(githubOutput);
    else {
      console.error(
        'Usage: node scripts/ci/mutation-baseline.mjs [--report <path>] [--baseline <path>] [--update <path>] [--summary <path>] [--tolerance <pp>] [--config <path>] [--alert <path>] [--alert-md <path>] [--github-output <path>]'
      );
      process.exit(2);
    }
  }
  if (!Number.isFinite(options.tolerance) || options.tolerance < 0) {
    console.error('❌ --tolerance must be a non-negative number');
    process.exit(2);
  }
  return options;
}

async function loadCurrentScoreDefinition(configPath) {
  if (!existsSync(configPath)) {
    throw new Error(`Stryker config not found: ${configPath}`);
  }
  const module = await import(pathToFileURL(configPath).href);
  const config = module.default ?? module;
  return computeScoreDefinition({ config });
}

function writeGithubOutput(filePath, values) {
  if (!filePath) return;
  mkdirSync(dirname(filePath), { recursive: true });
  const lines = Object.entries(values).map(
    ([key, value]) => `${key}=${String(value ?? '')}`
  );
  appendFileSync(filePath, `${lines.join('\n')}\n`);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const write = (filePath, contents) => {
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, contents);
  };
  const emptyResult = {
    score: null,
    detected: 0,
    undetected: 0,
    total: 0,
    survivors: [],
    errored: [],
  };

  const publish = ({
    verdict,
    reason,
    result = emptyResult,
    baseline = null,
    proposed = null,
    scoreDefinition = null,
    triage = [],
    failed = true,
  }) => {
    const alert = classifyMutationAlert(verdict);
    const summary = renderMutationSummary({
      verdict,
      reason,
      result,
      baseline,
      proposed,
      triage,
      alert,
      scoreDefinition,
    });
    const alertRecord = buildAlertRecord({
      verdict,
      reason,
      alert,
      triage,
      result,
      baseline,
      proposed,
      scoreDefinition,
    });
    write(options.summary, summary);
    write(options.alert, `${JSON.stringify(alertRecord, null, 2)}\n`);
    write(options.alertMd, renderAlertMarkdown(alertRecord));
    writeGithubOutput(options.githubOutput, {
      verdict,
      alert_kind: alert.kind,
      alert_channel: alert.channel,
      alert_owners: alertRecord.owners.join(','),
      score: result.score ?? '',
    });
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
    }
    const log = failed ? console.error : console.log;
    log(`Mutation verdict: ${verdict} — ${reason}`);
    log(summary);
    if (proposed) {
      log(
        `📝 Proposed baseline written to ${options.update} (update via PR, never a direct commit to main).`
      );
    }
    process.exitCode = failed ? 1 : 0;
  };

  let scoreDefinition = null;
  try {
    scoreDefinition = await loadCurrentScoreDefinition(options.config);
  } catch (error) {
    publish({
      verdict: 'tool-failure',
      reason: `cannot load score definition from ${options.config}: ${error instanceof Error ? error.message : String(error)}`,
    });
    return;
  }

  if (!existsSync(options.report)) {
    const message = `mutation report missing at ${options.report} — the tool did not produce results (not a regression)`;
    publish({ verdict: 'tool-failure', reason: message, scoreDefinition });
    return;
  }

  let report;
  try {
    report = JSON.parse(readFileSync(options.report, 'utf8'));
  } catch (error) {
    publish({
      verdict: 'tool-failure',
      reason: `cannot parse mutation report: ${error.message}`,
      scoreDefinition,
    });
    return;
  }

  const result = computeMutationScore(report);
  const ownerMap = loadOwnerMap();
  const triage = triageSurvivors(result.survivors, ownerMap);

  let baseline = null;
  let baselineError = null;
  if (existsSync(options.baseline)) {
    try {
      baseline = JSON.parse(readFileSync(options.baseline, 'utf8'));
    } catch (error) {
      baselineError = error.message;
    }
  }

  const evaluation = baselineError
    ? { verdict: 'corrupt', reason: `baseline is unreadable: ${baselineError}` }
    : evaluateMutationBaseline({
        baseline,
        score: result.score,
        tolerance: options.tolerance,
        scoreDefinition,
      });

  const shouldPropose = ['record', 'pass-raise', 're-record'].includes(
    evaluation.verdict
  );
  const proposed = shouldPropose
    ? proposedBaseline({
        score: result.score,
        result,
        thresholds: report.thresholds ?? baseline?.thresholds,
        scoreDefinition,
      })
    : null;
  if (proposed) write(options.update, `${JSON.stringify(proposed, null, 2)}\n`);

  const failed = ['regress', 'corrupt', 'no-mutants', 're-record'].includes(
    evaluation.verdict
  );
  publish({
    verdict: evaluation.verdict,
    reason: evaluation.reason,
    result,
    baseline,
    proposed,
    scoreDefinition,
    triage,
    failed,
  });
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    console.error(`❌ Mutation baseline error: ${error.message}`);
    process.exitCode = 1;
  });
}
