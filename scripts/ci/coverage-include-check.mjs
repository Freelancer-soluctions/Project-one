#!/usr/bin/env node

/**
 * Asserts that both workspace Vitest configs define `coverage.include`.
 * change `ci-coverage-include-universe`, task 5.1.
 */
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { fileURLToPath } from 'node:url';
const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const WORKSPACES = ['client', 'server'];

async function loadWorkspaceConfig(workspace) {
  const workspaceRoot = join(ROOT, 'apps', workspace);
  const candidates = ['vitest.config.ts', 'vitest.config.js'].map((name) =>
    join(workspaceRoot, name)
  );
  const configPath = candidates.find((candidate) => existsSync(candidate));
  if (!configPath) throw new Error(`No Vitest config found for ${workspace}`);
  return (await import(pathToFileURL(configPath).href)).default;
}

function unwrapConfig(config) {
  // Vitest configs are often mergeConfig(shared, defineConfig({...})) objects.
  // The merged shape exposes `test`.
  return config;
}

let failed = false;
for (const workspace of WORKSPACES) {
  const config = await loadWorkspaceConfig(workspace);
  const cfg = unwrapConfig(config);
  const include = cfg?.test?.coverage?.include;
  if (!Array.isArray(include) || include.length === 0) {
    console.error(`❌ ${workspace}: coverage.include is missing or empty`);
    failed = true;
  } else {
    console.log(
      `✅ ${workspace}: coverage.include = ${JSON.stringify(include)}`
    );
  }
}

if (failed) process.exit(1);
