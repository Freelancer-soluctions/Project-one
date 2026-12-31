#!/usr/bin/env node

/**
 * Adaptive shard sizing (change `ci-tia-gaps-implementation`, F6).
 *
 * Computes `min(maxShards, ceil(selectedFiles / perShardBudget))`.
 *
 * Usage:
 *   node scripts/ci/shard-plan.mjs --selected=<n> --maxShards=<n> --perShardBudget=<n>
 * Prints the shard count to stdout.
 */
function arg(name) {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a ? Number(a.split('=').slice(1).join('=')) : NaN;
}

const selected = arg('selected');
const maxShards = arg('maxShards');
const perShardBudget = arg('perShardBudget');

if ([selected, maxShards, perShardBudget].some((n) => Number.isNaN(n))) {
  console.error(
    'Usage: shard-plan.mjs --selected=N --maxShards=N --perShardBudget=N'
  );
  process.exit(2);
}

const shards =
  perShardBudget <= 0
    ? 1
    : Math.min(maxShards, Math.ceil(selected / perShardBudget));
console.log(Math.max(1, shards));
