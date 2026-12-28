#!/usr/bin/env node

// ============================================================================
// dora-metrics-export.mjs — DORA metrics export (Stage 11).
// Change `cd-stage11-dora-export`.
// ============================================================================
// Exporta las cinco métricas DORA vigentes (fuente: dora.dev) desde el deploy
// history de Stages 7-10 (deployments de producción):
//   1. change lead time               (primer commit → deploy en producción)
//   2. deployment frequency           (deploys exitosos por día/semana)
//   3. failed deployment recovery time (deploy fallido → recuperación)
//   4. change fail rate               (% deploys fallidos / total)
//   5. deployment rework rate         (% deploys no planificados / total)
//
// Es un reporte, NO un gate de merge. Falla (exit 1) si el deploy history o
// la API de GitHub no se pueden leer (el workflow notifica el fallo).
//
// Uso:
//   node scripts/ci/dora-metrics-export.mjs --history deploy-history.json \
//     [--days 30] [--now 2026-12-18T00:00:00Z] \
//     [--out-json dora-metrics/dora-metrics.json] \
//     [--out-md dora-metrics/dora-metrics-summary.md]
//   node scripts/ci/dora-metrics-export.mjs --github --repo owner/repo \
//     --token "$GH_TOKEN" [--days 30]
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPORT_KIND = 'stage11-dora-export';
export const SOURCE_URL = 'https://dora.dev/';
export const METRIC_KEYS = [
  'changeLeadTime',
  'deploymentFrequency',
  'failedDeploymentRecoveryTime',
  'changeFailureRate',
  'deploymentReworkRate',
];
export const METRIC_LABELS = {
  changeLeadTime: 'Change lead time',
  deploymentFrequency: 'Deployment frequency',
  failedDeploymentRecoveryTime: 'Failed deployment recovery time',
  changeFailureRate: 'Change fail rate',
  deploymentReworkRate: 'Deployment rework rate',
};

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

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

function toMs(value) {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

function round(value, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle];
  return (sorted[middle - 1] + sorted[middle]) / 2;
}

function summarizeHours(values) {
  const sampleSize = values.length;
  const medianValue = median(values);
  const average =
    sampleSize > 0
      ? values.reduce((sum, value) => sum + value, 0) / sampleSize
      : null;
  return {
    valueHours: sampleSize > 0 ? round(medianValue) : null,
    medianHours: sampleSize > 0 ? round(medianValue) : null,
    averageHours: sampleSize > 0 ? round(average) : null,
    sampleSize,
    unit: 'hours',
  };
}

/**
 * Normaliza el deploy history a una lista de deployments con fechas válidas.
 *
 * @param {unknown} history
 * @returns {Array<object>}
 */
export function normalizeHistory(history) {
  const raw = Array.isArray(history)
    ? history
    : Array.isArray(history?.deployments)
      ? history.deployments
      : null;
  if (!raw) {
    throw new Error(
      'deploy history inválido: se espera una lista o { deployments: [] }'
    );
  }
  return raw.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`deployment #${index + 1}: debe ser un objeto`);
    }
    const deployedAt = String(entry.deployedAt ?? entry.createdAt ?? '').trim();
    if (!toMs(deployedAt)) {
      throw new Error(
        `deployment #${index + 1}: deployedAt inválido o ausente (ISO 8601 requerido)`
      );
    }
    const environment = String(entry.environment ?? 'production')
      .trim()
      .toLowerCase();
    const rawStatus = String(entry.status ?? entry.conclusion ?? '')
      .trim()
      .toLowerCase();
    const status =
      rawStatus === 'success' ||
      rawStatus === 'succeeded' ||
      rawStatus === 'ready'
        ? 'success'
        : 'failed';
    const firstCommitAtRaw = String(
      entry.firstCommitAt ?? entry.commitAt ?? ''
    ).trim();
    const recoveredAtRaw = String(entry.recoveredAt ?? '').trim();
    const ref = String(entry.ref ?? '').trim();
    const rework =
      entry.rework === true ||
      entry.isRework === true ||
      entry.reworkOf !== undefined ||
      /^hotfix\//i.test(ref);
    return {
      id: String(entry.id ?? `deployment-${index + 1}`),
      environment,
      sha: String(entry.sha ?? ''),
      ref,
      status,
      deployedAt,
      firstCommitAt: toMs(firstCommitAtRaw) !== null ? firstCommitAtRaw : null,
      recoveredAt: toMs(recoveredAtRaw) !== null ? recoveredAtRaw : null,
      rework,
    };
  });
}

/**
 * Calcula las cinco métricas DORA sobre la ventana de días indicada.
 *
 * @param {{deployments?: Array<object>, now?: Date|string, days?: number|string}} input
 */
export function computeDoraMetrics({
  deployments = [],
  now = new Date(),
  days = 30,
} = {}) {
  const nowMs = now instanceof Date ? now.getTime() : toMs(String(now));
  if (nowMs === null || Number.isNaN(nowMs)) {
    throw new Error(`referencia "now" inválida: ${String(now)}`);
  }
  const rawDays = String(days).trim();
  if (!/^\d+$/.test(rawDays) || Number.parseInt(rawDays, 10) <= 0) {
    throw new Error(`ventana inválida --days="${days}" (entero > 0 requerido)`);
  }
  const windowDays = Number.parseInt(rawDays, 10);
  const windowStartMs = nowMs - windowDays * DAY_MS;

  const all = normalizeHistory({ deployments });
  const production = all
    .filter((deployment) => deployment.environment === 'production')
    .map((deployment) => ({
      ...deployment,
      deployedAtMs: toMs(deployment.deployedAt),
    }))
    .sort((a, b) => a.deployedAtMs - b.deployedAtMs);
  const inWindow = production.filter(
    (deployment) =>
      deployment.deployedAtMs >= windowStartMs &&
      deployment.deployedAtMs <= nowMs
  );

  const successful = inWindow.filter(
    (deployment) => deployment.status === 'success'
  );
  const failed = inWindow.filter(
    (deployment) => deployment.status !== 'success'
  );
  const rework = inWindow.filter((deployment) => deployment.rework);

  // 1. Change lead time: first commit → successful production deploy.
  const leadTimesHours = [];
  for (const deployment of successful) {
    const commitMs = toMs(deployment.firstCommitAt);
    if (commitMs === null) continue;
    if (commitMs > deployment.deployedAtMs) continue;
    leadTimesHours.push((deployment.deployedAtMs - commitMs) / HOUR_MS);
  }
  const changeLeadTime = summarizeHours(leadTimesHours);

  // 2. Deployment frequency: successful production deploys per day/week.
  const perDay = successful.length / windowDays;
  const deploymentFrequency = {
    value: round(perDay),
    perDay: round(perDay),
    perWeek: round(perDay * 7),
    count: successful.length,
    windowDays,
    unit: 'deployments/day',
  };

  // 3. Failed deployment recovery time: failed deploy → recovery.
  const recoveryHours = [];
  for (const deployment of failed) {
    let recoveredMs = toMs(deployment.recoveredAt);
    if (recoveredMs === null) {
      const nextSuccess = production.find(
        (candidate) =>
          candidate.status === 'success' &&
          candidate.deployedAtMs > deployment.deployedAtMs
      );
      if (nextSuccess) recoveredMs = nextSuccess.deployedAtMs;
    }
    if (recoveredMs === null || recoveredMs < deployment.deployedAtMs) continue;
    recoveryHours.push((recoveredMs - deployment.deployedAtMs) / HOUR_MS);
  }
  const failedDeploymentRecoveryTime = summarizeHours(recoveryHours);

  // 4. Change fail rate: failed / total production deployments.
  const total = inWindow.length;
  const changeFailureRate = {
    value: total > 0 ? round((failed.length / total) * 100) : null,
    percent: total > 0 ? round((failed.length / total) * 100) : null,
    failures: failed.length,
    total,
    unit: 'percent',
  };

  // 5. Deployment rework rate: unplanned/rework / total production deployments.
  const deploymentReworkRate = {
    value: total > 0 ? round((rework.length / total) * 100) : null,
    percent: total > 0 ? round((rework.length / total) * 100) : null,
    rework: rework.length,
    total,
    unit: 'percent',
  };

  const metrics = {
    changeLeadTime,
    deploymentFrequency,
    failedDeploymentRecoveryTime,
    changeFailureRate,
    deploymentReworkRate,
  };
  const metricsPresent = METRIC_KEYS.filter(
    (key) => metrics[key] && typeof metrics[key] === 'object'
  );

  return {
    version: 1,
    kind: REPORT_KIND,
    source: SOURCE_URL,
    generatedAt: new Date(nowMs).toISOString(),
    window: {
      from: new Date(windowStartMs).toISOString(),
      to: new Date(nowMs).toISOString(),
      days: windowDays,
    },
    metrics,
    metricsPresent,
    allFivePresent: metricsPresent.length === METRIC_KEYS.length,
    totals: {
      deployments: all.length,
      production: production.length,
      inWindow: total,
      successful: successful.length,
      failed: failed.length,
      rework: rework.length,
    },
    verdict: 'REPORT',
  };
}

function formatValue(key, metric) {
  if (metric.value === null || metric.value === undefined) return 'n/a';
  if (key === 'changeLeadTime' || key === 'failedDeploymentRecoveryTime') {
    return `${metric.valueHours} h (mediana; media ${metric.averageHours} h; n=${metric.sampleSize})`;
  }
  if (key === 'deploymentFrequency') {
    return `${metric.perDay}/día (${metric.perWeek}/semana; n=${metric.count})`;
  }
  return `${metric.percent}% (${metric.value}; n=${metric.total})`;
}

export function renderSummaryMarkdown(report) {
  const lines = [
    `## Stage 11 DORA Metrics Export — ${report.window.from.slice(0, 10)} → ${report.window.to.slice(0, 10)}`,
    '',
    `- **Source:** ${report.source}`,
    `- **Window:** ${report.window.days} day(s)`,
    `- **Production deployments in window:** ${report.totals.inWindow} (${report.totals.successful} successful, ${report.totals.failed} failed, ${report.totals.rework} rework)`,
    `- **All five metrics present:** ${report.allFivePresent ? 'yes' : 'no'}`,
    '',
    '| DORA metric | Value |',
    '| --- | --- |',
  ];
  for (const key of METRIC_KEYS) {
    lines.push(
      `| ${METRIC_LABELS[key]} | ${formatValue(key, report.metrics[key])} |`
    );
  }
  lines.push('');
  lines.push(
    '> Reporting only (not a merge gate). Metrics follow dora.dev definitions: only production deployments count.'
  );
  return `${lines.join('\n')}\n`;
}

/**
 * Recoge el deploy history de producción desde la API de GitHub.
 * Fuente: deployments de entorno `production` + sus statuses + fecha del commit.
 *
 * @param {{repo: string, token: string, fetchImpl?: Function, perPage?: number}} options
 */
export async function collectGithubHistory({
  repo,
  token,
  fetchImpl = globalThis.fetch,
  perPage = 100,
}) {
  if (typeof repo !== 'string' || !/^[^/]+\/[^/]+$/.test(repo)) {
    throw new Error(`--repo inválido: "${repo}" (se espera owner/repo)`);
  }
  if (typeof token !== 'string' || token.trim() === '') {
    throw new Error('--token o GITHUB_TOKEN requerido para --github');
  }
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'project-one-dora-export',
  };
  const get = async (url) => {
    const response = await fetchImpl(url, { headers });
    if (!response.ok) {
      throw new Error(
        `GitHub API ${response.status} en ${url} (fail-closed: sin deploy history no hay export)`
      );
    }
    return response.json();
  };
  const base = `https://api.github.com/repos/${repo}`;
  const rawDeployments = [];
  for (let page = 1; page <= 10; page += 1) {
    const batch = await get(
      `${base}/deployments?environment=production&per_page=${perPage}&page=${page}`
    );
    if (!Array.isArray(batch) || batch.length === 0) break;
    rawDeployments.push(...batch);
    if (batch.length < perPage) break;
  }
  const commitCache = new Map();
  const deployments = [];
  for (const deployment of rawDeployments) {
    if (
      String(deployment?.environment ?? 'production').toLowerCase() !==
      'production'
    ) {
      continue;
    }
    let statuses = [];
    if (typeof deployment.statuses_url === 'string') {
      statuses = await get(`${deployment.statuses_url}?per_page=100`).catch(
        () => []
      );
    }
    const latest =
      Array.isArray(statuses) && statuses.length > 0 ? statuses[0] : null;
    const state = latest ? String(latest.state).toLowerCase() : '';
    // Solo estados terminales cuentan; los no-terminales (in_progress/queued/
    // pending) se omiten para no inflar CFR ni recovery time.
    if (!['success', 'failure', 'error', 'inactive'].includes(state)) {
      continue;
    }
    const status = state === 'success' ? 'success' : 'failed';
    const deployedAt = latest?.created_at || deployment.created_at;
    let firstCommitAt = null;
    const sha = typeof deployment.sha === 'string' ? deployment.sha : '';
    if (sha) {
      if (!commitCache.has(sha)) {
        const commit = await get(`${base}/commits/${sha}`).catch(() => null);
        commitCache.set(sha, commit?.commit?.committer?.date ?? null);
      }
      firstCommitAt = commitCache.get(sha);
    }
    const ref = typeof deployment.ref === 'string' ? deployment.ref : '';
    deployments.push({
      id: String(deployment.id ?? `deployment-${deployments.length + 1}`),
      environment: 'production',
      sha,
      ref,
      status,
      firstCommitAt,
      deployedAt,
      rework:
        deployment.payload?.isRework === true ||
        deployment.payload?.reworkOf !== undefined ||
        /^hotfix\//i.test(ref),
    });
  }
  return { version: 1, kind: 'deploy-history', deployments };
}

async function main(argv) {
  const args = parseArgs(argv);
  const days = args.days ?? process.env.DORA_WINDOW_DAYS ?? '30';
  const now = args.now ?? new Date().toISOString();
  let history;
  if (args.github) {
    const repo = args.repo ?? process.env.GITHUB_REPOSITORY ?? '';
    const token =
      args.token ?? process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN ?? '';
    history = await collectGithubHistory({ repo, token });
  } else {
    const historyPath = args.history ?? 'deploy-history.json';
    if (!fs.existsSync(historyPath)) {
      throw new Error(
        `deploy history ausente: ${historyPath} (fail-closed: sin history no hay export)`
      );
    }
    history = JSON.parse(fs.readFileSync(historyPath, 'utf8'));
  }
  const deployments = Array.isArray(history)
    ? history
    : Array.isArray(history?.deployments)
      ? history.deployments
      : null;
  if (!deployments) {
    throw new Error(
      'deploy history inválido: se espera una lista o { deployments: [] }'
    );
  }
  const report = computeDoraMetrics({ deployments, now, days });
  const jsonPath = path.resolve(
    args['out-json'] ?? 'dora-metrics/dora-metrics.json'
  );
  const mdPath = path.resolve(
    args['out-md'] ?? 'dora-metrics/dora-metrics-summary.md'
  );
  fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
  fs.mkdirSync(path.dirname(mdPath), { recursive: true });
  fs.writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(mdPath, renderSummaryMarkdown(report));
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      renderSummaryMarkdown(report)
    );
  }
  console.log(
    `✅ DORA export (${report.allFivePresent ? '5/5 métricas' : 'faltan métricas'}): ${report.totals.inWindow} deploy(s) de producción en ${report.window.days} día(s) → ${jsonPath}`
  );
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((error) => {
      console.error(
        `❌ DORA export error: ${error instanceof Error ? error.message : String(error)}`
      );
      process.exit(1);
    });
}
