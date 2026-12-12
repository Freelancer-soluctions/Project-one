import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PROTECTED_TAG_PATTERN, buildTagRuleset } from './tag-ruleset.mjs';

const SCRIPT = fileURLToPath(new URL('./tag-ruleset.mjs', import.meta.url));

function runCli(args) {
  try {
    return {
      status: 0,
      stdout: execFileSync(process.execPath, [SCRIPT, ...args], {
        stdio: 'pipe',
        encoding: 'utf8',
      }),
      stderr: '',
    };
  } catch (error) {
    return {
      status: error.status,
      stdout: error.stdout ?? '',
      stderr: error.stderr ?? '',
    };
  }
}

describe('buildTagRuleset', () => {
  it('builds a tag ruleset that restricts creation, update and deletion', () => {
    const { payload, errors } = buildTagRuleset({ appIntegrationId: 123456 });

    expect(errors).toEqual([]);
    expect(payload).toMatchObject({
      target: 'tag',
      enforcement: 'active',
      conditions: {
        ref_name: { include: [PROTECTED_TAG_PATTERN], exclude: [] },
      },
    });
    expect(payload.rules).toEqual([
      { type: 'creation' },
      { type: 'update' },
      { type: 'deletion' },
    ]);
  });

  it('only whitelists the release GitHub App in the bypass list', () => {
    const { payload } = buildTagRuleset({ appIntegrationId: '777' });

    expect(payload.bypass_actors).toEqual([
      { actor_id: 777, actor_type: 'Integration', bypass_mode: 'always' },
    ]);
  });

  it('refuses to build without an app integration id (no silent open bypass)', () => {
    for (const value of [undefined, null, '', 0, -1, 'abc', 1.5]) {
      const { payload, errors } = buildTagRuleset({ appIntegrationId: value });
      expect(payload).toBeNull();
      expect(errors.join('\n')).toContain('appIntegrationId');
    }
  });

  it('accepts a custom ruleset name', () => {
    const { payload } = buildTagRuleset({
      appIntegrationId: 42,
      name: 'Release tags',
    });
    expect(payload.name).toBe('Release tags');
  });
});

describe('tag-ruleset (CLI)', () => {
  it('prints the JSON payload', () => {
    const { status, stdout } = runCli([
      '--app-integration-id',
      '999',
      '--name',
      'Release tags',
    ]);

    expect(status).toBe(0);
    const payload = JSON.parse(stdout);
    expect(payload.name).toBe('Release tags');
    expect(payload.bypass_actors[0].actor_id).toBe(999);
  });

  it('exits 1 without --app-integration-id', () => {
    const { status, stderr } = runCli([]);
    expect(status).toBe(1);
    expect(stderr).toContain('Usage:');
  });

  it('exits 1 on an invalid integration id', () => {
    const { status, stderr } = runCli(['--app-integration-id', 'not-a-number']);
    expect(status).toBe(1);
    expect(stderr).toContain('appIntegrationId inválido');
  });
});
