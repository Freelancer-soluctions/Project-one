import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();

async function loadWorkspaceConfig(workspace) {
  const workspaceRoot = join(ROOT, 'apps', workspace);
  const candidates = ['vitest.config.ts', 'vitest.config.js'].map((name) =>
    join(workspaceRoot, name)
  );
  const configPath = candidates.find((candidate) => existsSync(candidate));
  if (!configPath) throw new Error(`No Vitest config found for ${workspace}`);
  return (await import(pathToFileURL(configPath).href)).default;
}

// Scenario "Include absent excludes unimported files" (spec) is documented as
// out-of-scope here: it requires temporarily removing coverage.include from a
// config and re-running the full suite, which is covered by the CI guard and
// the change's design doc rather than a unit test.

describe('coverage include configured', () => {
  it('server config defines coverage.include', async () => {
    const config = await loadWorkspaceConfig('server');
    expect(Array.isArray(config?.test?.coverage?.include)).toBe(true);
    expect(config.test.coverage.include.length).toBeGreaterThan(0);
  });

  it('client config defines coverage.include', async () => {
    const config = await loadWorkspaceConfig('client');
    expect(Array.isArray(config?.test?.coverage?.include)).toBe(true);
    expect(config.test.coverage.include.length).toBeGreaterThan(0);
  });
});
