#!/usr/bin/env node

/**
 * TIA miss-detection (change `ci-tia-gaps-implementation`, F4).
 *
 * Compares nightly full-run failures against the would-be TIA selection and
 * reports misses with ::error::. Advisory (does not block nightly).
 *
 * Usage:
 *   node scripts/ci/tia-miss-check.mjs --failed=<file> --selected=<file>
 *
 * --failed: path to a file listing failed test paths (one per line)
 * --selected: path to tia-selection.json or a file listing selected test paths
 */
import fs from 'node:fs';

function arg(name) {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a ? a.split('=').slice(1).join('=') : null;
}

function readLines(p) {
  if (!p || !fs.existsSync(p)) return [];
  return fs
    .readFileSync(p, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

const failed = new Set(readLines(arg('failed')));
let selected = new Set();
const selectedPath = arg('selected');
if (selectedPath && fs.existsSync(selectedPath)) {
  const raw = fs.readFileSync(selectedPath, 'utf8');
  try {
    const j = JSON.parse(raw);
    if (Array.isArray(j.selected)) selected = new Set(j.selected);
    else if (Array.isArray(j.files)) selected = new Set(j.files);
  } catch {
    selected = new Set(readLines(selectedPath));
  }
}

const misses = [...failed].filter((f) => !selected.has(f));
for (const m of misses) {
  console.error(
    `::error::TIA miss: ${m} failed in nightly but was not selected`
  );
}
if (misses.length > 0) {
  // Append to trend jsonl if possible
  const trendPath = arg('trend') || 'reports/tia-trend.jsonl';
  try {
    const entry = { ts: new Date().toISOString(), misses: misses.length };
    fs.appendFileSync(trendPath, JSON.stringify(entry) + '\n');
  } catch {
    // best-effort
  }
}
console.log(`misses=${misses.length}`);
process.exit(0);
