import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EXPECTED_RULESET_NAME,
  evaluateTagRuleset,
  fetchTagRulesetById,
  fetchTagRulesets,
  findRuleset,
  main,
} from './tag-ruleset-verify.mjs';

const SCRIPT = fileURLToPath(
  new URL('./tag-ruleset-verify.mjs', import.meta.url)
);
const APP_ID = 4242;

function liveRuleset(overrides = {}) {
  return {
    id: 123,
    name: EXPECTED_RULESET_NAME,
    target: 'tag',
    enforcement: 'active',
    conditions: {
      ref_name: { include: ['refs/tags/v*.*.*'], exclude: [] },
    },
    rules: [{ type: 'creation' }, { type: 'update' }, { type: 'deletion' }],
    bypass_actors: [
      { actor_id: APP_ID, actor_type: 'Integration', bypass_mode: 'always' },
    ],
    ...overrides,
  };
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const tempDirs = [];
function makeOutputFile() {
  const dir = mkdtempSync(path.join(tmpdir(), 'tag-ruleset-verify-'));
  tempDirs.push(dir);
  return path.join(dir, 'github-output');
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

const MAIN_ENV = {
  GITHUB_REPOSITORY: 'owner/repo',
  RULESET_ADMIN_TOKEN: 'admin-token',
  APP_ID: String(APP_ID),
};

function runCli(args, env = {}) {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      GITHUB_REPOSITORY: '',
      RULESET_ADMIN_TOKEN: '',
      IMMUTABLE_RELEASES_TOKEN: '',
      GITHUB_TOKEN: '',
      GH_TOKEN: '',
      APP_ID: '',
      ...env,
    },
  });
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

describe('findRuleset', () => {
  it('finds the ruleset by name and ignores other rulesets', () => {
    const list = [
      { id: 1, name: 'Branch protection' },
      { id: 2, name: EXPECTED_RULESET_NAME },
    ];
    expect(findRuleset(list)).toMatchObject({ id: 2 });
  });

  it('returns null when the ruleset is absent', () => {
    expect(findRuleset([])).toBeNull();
    expect(findRuleset(undefined)).toBeNull();
    expect(findRuleset([{ id: 1, name: 'Other' }])).toBeNull();
  });
});

describe('evaluateTagRuleset', () => {
  it('passes when the live ruleset matches buildTagRuleset()', () => {
    expect(
      evaluateTagRuleset({ live: liveRuleset(), appIntegrationId: APP_ID })
    ).toEqual({ verdict: 'ok', findings: [] });
  });

  it('ignores server-added fields (id, links, timestamps, etc.)', () => {
    const live = liveRuleset({
      node_id: 'RRS_123',
      source: 'repo/owner/repo',
      created_at: '2026-01-01T00:00:00Z',
      current_user_can_bypass: 'never',
      _links: { self: { href: '...' } },
    });
    expect(evaluateTagRuleset({ live, appIntegrationId: APP_ID }).verdict).toBe(
      'ok'
    );
  });

  it('fails when enforcement is not active (ruleset silently disabled)', () => {
    const result = evaluateTagRuleset({
      live: liveRuleset({ enforcement: 'evaluate' }),
      appIntegrationId: APP_ID,
    });
    expect(result.verdict).toBe('drift');
    expect(result.findings.join(' ')).toContain('enforcement');
  });

  it('fails when the target is not tag', () => {
    const result = evaluateTagRuleset({
      live: liveRuleset({ target: 'branch' }),
      appIntegrationId: APP_ID,
    });
    expect(result.verdict).toBe('drift');
    expect(result.findings.join(' ')).toContain('target');
  });

  it('fails when the protected ref pattern changes', () => {
    const live = liveRuleset({
      conditions: { ref_name: { include: ['refs/tags/v1.*'], exclude: [] } },
    });
    const result = evaluateTagRuleset({ live, appIntegrationId: APP_ID });
    expect(result.verdict).toBe('drift');
    expect(result.findings.join(' ')).toContain('include');
  });

  it('fails when a rule is removed (e.g. deletion)', () => {
    const live = liveRuleset({ rules: [{ type: 'creation' }] });
    const result = evaluateTagRuleset({ live, appIntegrationId: APP_ID });
    expect(result.verdict).toBe('drift');
    expect(result.findings.join(' ')).toContain('faltan');
    expect(result.findings.join(' ')).toContain('deletion');
  });

  it('fails when the bypass is widened with a RepositoryRole', () => {
    const live = liveRuleset({
      bypass_actors: [
        { actor_id: APP_ID, actor_type: 'Integration', bypass_mode: 'always' },
        { actor_id: 5, actor_type: 'RepositoryRole', bypass_mode: 'always' },
      ],
    });
    const result = evaluateTagRuleset({ live, appIntegrationId: APP_ID });
    expect(result.verdict).toBe('drift');
    expect(result.findings.join(' ')).toContain('prohibidos');
  });

  it('fails when the bypass points to a different app', () => {
    const live = liveRuleset({
      bypass_actors: [
        { actor_id: 999, actor_type: 'Integration', bypass_mode: 'always' },
      ],
    });
    const result = evaluateTagRuleset({ live, appIntegrationId: APP_ID });
    expect(result.verdict).toBe('drift');
    expect(result.findings.join(' ')).toContain(String(APP_ID));
  });

  it('fails when the bypass is empty', () => {
    const result = evaluateTagRuleset({
      live: liveRuleset({ bypass_actors: [] }),
      appIntegrationId: APP_ID,
    });
    expect(result.verdict).toBe('drift');
  });

  it('fails when bypass_mode is not always', () => {
    const live = liveRuleset({
      bypass_actors: [
        {
          actor_id: APP_ID,
          actor_type: 'Integration',
          bypass_mode: 'pull_request',
        },
      ],
    });
    const result = evaluateTagRuleset({ live, appIntegrationId: APP_ID });
    expect(result.verdict).toBe('drift');
    expect(result.findings.join(' ')).toContain('bypass_mode');
  });

  it('treats a missing bypass_actors as unknown, not empty', () => {
    const live = liveRuleset();
    delete live.bypass_actors;
    const result = evaluateTagRuleset({ live, appIntegrationId: APP_ID });
    expect(result.verdict).toBe('unknown');
    expect(result.findings.join(' ')).toContain('bypass_actors');
  });

  it('reports the ruleset as absent when there is no live detail', () => {
    expect(
      evaluateTagRuleset({ live: null, appIntegrationId: APP_ID }).verdict
    ).toBe('absent');
  });

  it('throws on an invalid app integration id', () => {
    expect(() =>
      evaluateTagRuleset({ live: liveRuleset(), appIntegrationId: 'abc' })
    ).toThrow(/appIntegrationId/);
  });
});

describe('fetchTagRulesets / fetchTagRulesetById', () => {
  it('calls the tag-targeted list endpoint', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify([{ id: 123 }]), { status: 200 })
      );

    const result = await fetchTagRulesets({
      repo: 'Freelancer-soluctions/Project-one',
      token: 'admin-token',
      fetchImpl,
    });

    expect(result.status).toBe(200);
    expect(fetchImpl.mock.calls[0][0]).toBe(
      'https://api.github.com/repos/Freelancer-soluctions/Project-one/rulesets?targets=tag'
    );
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe(
      'Bearer admin-token'
    );
  });

  it('calls the by-id endpoint', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ id: 123 }), { status: 200 })
      );

    await fetchTagRulesetById({
      repo: 'owner/repo',
      id: 123,
      token: 't',
      fetchImpl,
    });

    expect(fetchImpl.mock.calls[0][0]).toBe(
      'https://api.github.com/repos/owner/repo/rulesets/123'
    );
  });

  it('rejects an invalid repo or a missing token before calling the API', async () => {
    const fetchImpl = vi.fn();
    await expect(
      fetchTagRulesets({ repo: 'not-a-repo', token: 't', fetchImpl })
    ).rejects.toThrow('repo inválido');
    await expect(
      fetchTagRulesets({ repo: 'owner/repo', token: '', fetchImpl })
    ).rejects.toThrow('falta el token');
    await expect(
      fetchTagRulesetById({ repo: 'owner/repo', token: 't', fetchImpl })
    ).rejects.toThrow('falta el id');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('tag-immutability-drift.yml wiring', () => {
  const workflow = readFileSync(
    fileURLToPath(
      new URL(
        '../../.github/workflows/tag-immutability-drift.yml',
        import.meta.url
      )
    ),
    'utf8'
  );

  it('runs the verifier in a dedicated job gated by RULESET_GUARD_ENABLED', () => {
    expect(workflow).toContain('ruleset-config-drift:');
    expect(workflow).toContain(
      "if: github.event_name == 'workflow_dispatch' || vars.RULESET_GUARD_ENABLED == 'true'"
    );
    expect(workflow).toContain(
      'node scripts/ci/tag-ruleset-verify.mjs --check --app-integration-id "$APP_ID"'
    );
    expect(workflow).toContain('--fail-on-absent --fail-on-unknown');
  });

  it('grants issues:write without an invalid administration permission', () => {
    expect(workflow).toContain('issues: write');
    expect(workflow).not.toMatch(/^\s+administration:/m);
  });

  it('opens one labelled issue and dedups via an open-issue lookup', () => {
    expect(workflow).toContain("steps.verify.outputs.verdict != 'ok'");
    expect(workflow).toContain('VERDICT="${VERDICT:-error}"');
    expect(workflow).toContain(
      'gh issue list --state open --label ruleset-drift'
    );
    expect(workflow).toContain(
      'gh issue create --title "$TITLE" --label ruleset-drift'
    );
    expect(workflow).toContain('gh issue comment "$EXISTING"');
  });

  it('closes the issue when the verifier recovers', () => {
    expect(workflow).toContain("steps.verify.outputs.verdict == 'ok'");
    expect(workflow).toContain('gh issue close "$NUMBER" --reason completed');
  });
});

describe('main() orchestration', () => {
  const listOk = (body) => jsonResponse(body);

  it('writes verdict=ok and exits 0 when the ruleset matches', async () => {
    const output = makeOutputFile();
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(listOk([{ id: 123, name: EXPECTED_RULESET_NAME }]))
      .mockResolvedValueOnce(jsonResponse(liveRuleset()));

    const code = await main(
      ['--check'],
      { ...MAIN_ENV, GITHUB_OUTPUT: output },
      fetchImpl
    );

    expect(code).toBe(0);
    expect(readFileSync(output, 'utf8')).toContain('verdict=ok');
  });

  it('reports absent as warning by default and fails with --fail-on-absent', async () => {
    // Response nueva por llamada: un Response no se puede leer dos veces.
    const fetchImpl = vi.fn(() => Promise.resolve(listOk([])));

    const defaultOutput = makeOutputFile();
    expect(
      await main(
        ['--check'],
        { ...MAIN_ENV, GITHUB_OUTPUT: defaultOutput },
        fetchImpl
      )
    ).toBe(0);
    expect(readFileSync(defaultOutput, 'utf8')).toContain('verdict=absent');

    const failingOutput = makeOutputFile();
    expect(
      await main(
        ['--check', '--fail-on-absent'],
        { ...MAIN_ENV, GITHUB_OUTPUT: failingOutput },
        fetchImpl
      )
    ).toBe(1);
    expect(readFileSync(failingOutput, 'utf8')).toContain('verdict=absent');
  });

  it('treats 403 as unknown and can fail on it', async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(jsonResponse({}, 403)));

    const defaultOutput = makeOutputFile();
    expect(
      await main(
        ['--check'],
        { ...MAIN_ENV, GITHUB_OUTPUT: defaultOutput },
        fetchImpl
      )
    ).toBe(0);
    expect(readFileSync(defaultOutput, 'utf8')).toContain('verdict=unknown');

    const failingOutput = makeOutputFile();
    expect(
      await main(
        ['--check', '--fail-on-unknown'],
        { ...MAIN_ENV, GITHUB_OUTPUT: failingOutput },
        fetchImpl
      )
    ).toBe(1);
    expect(readFileSync(failingOutput, 'utf8')).toContain('verdict=unknown');
  });

  it('records verdict=unknown on an unexpected HTTP 500 status (transient API error)', async () => {
    const output = makeOutputFile();
    const env = { ...MAIN_ENV, GITHUB_OUTPUT: output };
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({}, 500));

    expect(await main(['--check'], env, fetchImpl)).toBe(0);
    expect(readFileSync(output, 'utf8')).toContain('verdict=unknown');
  });

  it('reports a ruleset deleted between LIST and by-id as absent', async () => {
    const output = makeOutputFile();
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(listOk([{ id: 123, name: EXPECTED_RULESET_NAME }]))
      .mockResolvedValueOnce(jsonResponse({ message: 'Not Found' }, 404));

    const code = await main(
      ['--check', '--fail-on-absent'],
      { ...MAIN_ENV, GITHUB_OUTPUT: output },
      fetchImpl
    );

    expect(code).toBe(1);
    expect(readFileSync(output, 'utf8')).toContain('verdict=absent');
  });
});

describe('tag-ruleset-verify (CLI)', () => {
  it('prints usage with --help', () => {
    const { status, stdout } = runCli(['--help']);
    expect(status).toBe(0);
    expect(stdout).toContain('Usage:');
  });

  it('exits 2 without a token', () => {
    const { status, stderr } = runCli([
      '--check',
      '--repo',
      'owner/repo',
      '--app-integration-id',
      String(APP_ID),
    ]);
    expect(status).toBe(2);
    expect(stderr).toContain('Falta un token');
  });

  it('exits 2 without the app integration id', () => {
    const { status, stderr } = runCli([
      '--check',
      '--repo',
      'owner/repo',
      '--token',
      't',
    ]);
    expect(status).toBe(2);
    expect(stderr).toContain('--app-integration-id');
  });

  it('rejects unknown flags instead of silently ignoring them', () => {
    const { status, stderr } = runCli([
      '--enable',
      '--repo',
      'owner/repo',
      '--token',
      't',
      '--app-integration-id',
      String(APP_ID),
    ]);
    expect(status).toBe(2);
    expect(stderr).toContain('Flags desconocidos');
  });

  it('exits 2 without a valid repo', () => {
    const { status, stderr } = runCli([
      '--check',
      '--token',
      't',
      '--app-integration-id',
      String(APP_ID),
    ]);
    expect(status).toBe(2);
    expect(stderr).toContain('owner/repo');
  });
});
