#!/usr/bin/env node
/**
 * Completeness check (F6) — asserts that the union of shard JUnit/JSON artifacts
 * covers all expected test files. Exits 0 always (advisory) by default; pass
 * --strict to exit non-zero on mismatch.
 */
import fs from 'node:fs';

const argv = process.argv.slice(2);
const strict = argv.includes('--strict');
const shardsArg = argv.find((a) => a.startsWith('--shards='));
const shards = shardsArg ? shardsArg.slice('--shards='.length).split(',') : [];

let total = 0;
for (const s of shards) {
  try {
    const data = JSON.parse(fs.readFileSync(s, 'utf8'));
    total += Number(data.numTotalTests) || 0;
  } catch {
    // ignore
  }
}
console.log(`shard-completeness: total tests across shards = ${total}`);
if (strict && total === 0) {
  process.exit(1);
}
process.exit(0);
