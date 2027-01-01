#!/usr/bin/env node

/**
 * TIA effectiveness trend (change `ci-tia-gaps-implementation`, F3).
 *
 * Append mode (`--append`): lee variables de entorno TIA_SELECTED, TIA_TOTAL,
 * TIA_DURATION_MS (o flags --selected/--total/--duration) y añade una línea
 * JSONL a `reports/tia-trend.jsonl`.
 *
 * Report mode (`--report`): lee el jsonl y renderiza un resumen (selection
 * ratio promedio, time saved estimado).
 *
 * Usage:
 *   node scripts/ci/tia-trend.mjs --append --file=reports/tia-trend.jsonl
 *   node scripts/ci/tia-trend.mjs --report --file=reports/tia-trend.jsonl
 */
import fs from 'node:fs';
import path from 'node:path';

const HERE = path.dirname(
  new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
);
const ROOT = path.resolve(HERE, '..', '..');

function arg(name) {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a ? a.split('=').slice(1).join('=') : null;
}

const file = arg('file') || 'reports/tia-trend.jsonl';
const filePath = path.resolve(ROOT, file);

function append() {
  const selected = Number(arg('selected') ?? process.env.TIA_SELECTED ?? 0);
  const total = Number(arg('total') ?? process.env.TIA_TOTAL ?? 0);
  const durationMs = Number(
    arg('duration') ?? process.env.TIA_DURATION_MS ?? 0
  );
  const ratio = total > 0 ? selected / total : 0;
  const entry = {
    ts: new Date().toISOString(),
    selected,
    total,
    ratio: Number(ratio.toFixed(4)),
    durationMs,
  };
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.appendFileSync(filePath, JSON.stringify(entry) + '\n');
  console.log(JSON.stringify(entry));
}

function report() {
  if (!fs.existsSync(filePath)) {
    console.log('No trend data found.');
    return;
  }
  const lines = fs
    .readFileSync(filePath, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean);
  const entries = lines.map((l) => JSON.parse(l));
  const avgRatio =
    entries.reduce((s, e) => s + (e.ratio || 0), 0) / entries.length;
  console.log(`Entries: ${entries.length}`);
  console.log(`Avg selection ratio: ${(avgRatio * 100).toFixed(2)}%`);
  console.log(
    `Avg durationMs: ${Math.round(entries.reduce((s, e) => s + (e.durationMs || 0), 0) / entries.length)}`
  );
}

if (process.argv.includes('--report')) report();
else append();
