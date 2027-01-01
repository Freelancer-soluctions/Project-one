#!/usr/bin/env node
/**
 * Coverage trend history (change `ci-coverage-enforcement-improvements`).
 *
 * Appends the measured totals of both workspaces to a versioned
 * `reports/coverage-history.json` file. The monthly ratchet workflow runs this
 * after its measurement step and commits the updated file through the existing
 * bot PR. A missing or corrupt history file fails with a clear error.
 *
 * File shape:
 *   {
 *     "version": 1,
 *     "latest": { "date": "YYYY-MM-DD", "client": {...}, "server": {...} },
 *     "history": [ { "date": "YYYY-MM-DD", "client": {...}, "server": {...} }, ... ]
 *   }
 *
 * The Shields.io dynamic JSON badge reads `$.latest.client.lines`.
 *
 * Usage:
 *   node scripts/ci/coverage-history.mjs record [--history <path>]
 *     [--client-summary <path>] [--server-summary <path>] [--date YYYY-MM-DD]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
export const DEFAULT_HISTORY_PATH = resolve(
  ROOT,
  'reports/coverage-history.json'
);
export const DEFAULT_CLIENT_SUMMARY = resolve(
  ROOT,
  'apps/client/coverage/coverage-summary.json'
);
export const DEFAULT_SERVER_SUMMARY = resolve(
  ROOT,
  'apps/server/tests/coverage/coverage-summary.json'
);
export const HISTORY_VERSION = 1;
const METRICS = ['statements', 'branches', 'functions', 'lines'];

function round(value) {
  return Math.round(value * 100) / 100;
}

/** Parse history JSON; missing/corrupt shapes fail with a clear message. */
export function parseHistory(text, source = 'coverage history') {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`${source} is corrupt: invalid JSON (${error.message})`);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`${source} is corrupt: expected a JSON object`);
  }
  if (data.version !== HISTORY_VERSION) {
    throw new Error(
      `${source} is corrupt: unsupported version ${JSON.stringify(data.version)}`
    );
  }
  if (!Array.isArray(data.history)) {
    throw new Error(`${source} is corrupt: history must be an array`);
  }
  for (const entry of data.history) {
    if (
      !entry ||
      typeof entry !== 'object' ||
      typeof entry.date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(entry.date)
    ) {
      throw new Error(
        `${source} is corrupt: history entry has an invalid date`
      );
    }
  }
  return data;
}

export function readHistoryFile(historyPath, { fs = {} } = {}) {
  const exists = fs.existsSync ?? existsSync;
  const read = fs.readFileSync ?? readFileSync;
  if (!exists(historyPath)) {
    throw new Error(`Coverage history file not found at ${historyPath}`);
  }
  return parseHistory(read(historyPath, 'utf8'), historyPath);
}

/** Totals for one workspace summary; throws when a metric is missing. */
export function totalsFromSummary(summary, label) {
  const result = {};
  for (const metric of METRICS) {
    const entry = summary?.total?.[metric];
    if (!entry || typeof entry.pct !== 'number') {
      throw new Error(`${label} coverage summary has no total.${metric}.pct`);
    }
    result[metric] = entry.total === 0 ? 100 : round(entry.pct);
  }
  return result;
}

export function buildHistoryEntry({ date, clientSummary, serverSummary }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
    throw new Error(`date must be YYYY-MM-DD (got ${String(date)})`);
  }
  return {
    date,
    client: totalsFromSummary(clientSummary, 'client'),
    server: totalsFromSummary(serverSummary, 'server'),
  };
}

/** Append an entry and keep `latest` in sync. Returns a new history object. */
export function appendHistoryEntry(history, entry) {
  return {
    ...history,
    version: HISTORY_VERSION,
    latest: entry,
    history: [...history.history, entry],
  };
}

export function latestHistoryEntry(history) {
  return history.latest ?? history.history.at(-1) ?? null;
}

function parseArgs(argv) {
  const args = {
    command: argv[0] ?? 'record',
    historyPath: DEFAULT_HISTORY_PATH,
    clientSummary: DEFAULT_CLIENT_SUMMARY,
    serverSummary: DEFAULT_SERVER_SUMMARY,
    date: new Date().toISOString().slice(0, 10),
  };
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--history') args.historyPath = resolve(argv[++i]);
    else if (arg === '--client-summary')
      args.clientSummary = resolve(argv[++i]);
    else if (arg === '--server-summary')
      args.serverSummary = resolve(argv[++i]);
    else if (arg === '--date') args.date = argv[++i];
    else throw new Error(`unknown argument: ${arg}`);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.command !== 'record') {
    throw new Error(`unknown command: ${args.command} (expected record)`);
  }
  const history = readHistoryFile(args.historyPath);
  for (const [label, filePath] of [
    ['client', args.clientSummary],
    ['server', args.serverSummary],
  ]) {
    if (!existsSync(filePath)) {
      throw new Error(`${label} coverage summary not found: ${filePath}`);
    }
  }
  const clientSummary = JSON.parse(readFileSync(args.clientSummary, 'utf8'));
  const serverSummary = JSON.parse(readFileSync(args.serverSummary, 'utf8'));
  const entry = buildHistoryEntry({
    date: args.date,
    clientSummary,
    serverSummary,
  });
  const updated = appendHistoryEntry(history, entry);
  writeFileSync(args.historyPath, `${JSON.stringify(updated, null, 2)}\n`);
  console.log(
    `✅ Coverage history updated: ${entry.date} client lines ${entry.client.lines}% / server lines ${entry.server.lines}%`
  );
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    await main();
  } catch (error) {
    console.error(`❌ ${error.message}`);
    process.exit(1);
  }
}
