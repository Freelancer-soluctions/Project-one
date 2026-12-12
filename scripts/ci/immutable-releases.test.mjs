import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  classifyImmutableReleasesStatus,
  evaluateImmutableReleases,
  requestImmutableReleases,
} from './immutable-releases.mjs';

const SCRIPT = fileURLToPath(
  new URL('./immutable-releases.mjs', import.meta.url)
);

function runCli(args, env = {}) {
  try {
    return {
      status: 0,
      stdout: execFileSync(process.execPath, [SCRIPT, ...args], {
        stdio: 'pipe',
        encoding: 'utf8',
        env: {
          ...process.env,
          GITHUB_REPOSITORY: '',
          IMMUTABLE_RELEASES_TOKEN: '',
          GITHUB_TOKEN: '',
          GH_TOKEN: '',
          ...env,
        },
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

describe('classifyImmutableReleasesStatus', () => {
  it('maps 200 to enabled and 404 to disabled', () => {
    expect(classifyImmutableReleasesStatus(200)).toBe('enabled');
    expect(classifyImmutableReleasesStatus(404)).toBe('disabled');
  });

  it('treats 401/403 as unknown (token without administration access)', () => {
    expect(classifyImmutableReleasesStatus(401)).toBe('unknown');
    expect(classifyImmutableReleasesStatus(403)).toBe('unknown');
  });

  it('treats any other status as an error', () => {
    for (const status of [0, 204, 500, 502]) {
      expect(classifyImmutableReleasesStatus(status)).toBe('error');
    }
  });
});

describe('evaluateImmutableReleases', () => {
  it('passes when immutable releases are enabled', () => {
    expect(
      evaluateImmutableReleases({ status: 200, failOnDisabled: true })
    ).toMatchObject({ state: 'enabled', level: 'info', exitCode: 0 });
  });

  it('warns (but does not fail) on 404 by default', () => {
    expect(evaluateImmutableReleases({ status: 404 })).toMatchObject({
      state: 'disabled',
      level: 'warning',
      exitCode: 0,
    });
  });

  it('fails closed on 404 when failOnDisabled is set (cron)', () => {
    const verdict = evaluateImmutableReleases({
      status: 404,
      failOnDisabled: true,
    });
    expect(verdict).toMatchObject({
      state: 'disabled',
      level: 'error',
      exitCode: 1,
    });
    expect(verdict.message).toContain('DESHABILITADO');
  });

  it('never confuses a permissions problem with disabled', () => {
    const verdict = evaluateImmutableReleases({
      status: 403,
      failOnDisabled: true,
    });
    expect(verdict).toMatchObject({
      state: 'unknown',
      level: 'warning',
      exitCode: 0,
    });
    expect(verdict.message).toContain('Administration:read');
  });

  it('can opt into failing on unknown', () => {
    expect(
      evaluateImmutableReleases({ status: 401, failOnUnknown: true })
    ).toMatchObject({ state: 'unknown', level: 'error', exitCode: 1 });
  });

  it('fails on unexpected HTTP statuses', () => {
    expect(evaluateImmutableReleases({ status: 500 })).toMatchObject({
      state: 'error',
      level: 'error',
      exitCode: 1,
    });
  });
});

describe('requestImmutableReleases', () => {
  it('calls the endpoint with the admin token and JSON headers', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ enabled: true, enforced_by_owner: false }),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }
      )
    );

    const result = await requestImmutableReleases({
      repo: 'Freelancer-soluctions/Project-one',
      token: 'admin-token',
      fetchImpl,
    });

    expect(result.status).toBe(200);
    expect(result.body).toEqual({ enabled: true, enforced_by_owner: false });

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(
      'https://api.github.com/repos/Freelancer-soluctions/Project-one/immutable-releases'
    );
    expect(init.method).toBe('GET');
    expect(init.headers.Authorization).toBe('Bearer admin-token');
    expect(init.headers.Accept).toBe('application/vnd.github+json');
  });

  it('supports PUT for enabling', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 204 }));

    const result = await requestImmutableReleases({
      repo: 'owner/repo',
      token: 't',
      method: 'PUT',
      fetchImpl,
    });

    expect(result.status).toBe(204);
    expect(fetchImpl.mock.calls[0][1].method).toBe('PUT');
  });

  it('rejects an invalid repo or a missing token before calling the API', async () => {
    const fetchImpl = vi.fn();
    await expect(
      requestImmutableReleases({ repo: 'not-a-repo', token: 't', fetchImpl })
    ).rejects.toThrow('repo inválido');
    await expect(
      requestImmutableReleases({ repo: 'owner/repo', token: '', fetchImpl })
    ).rejects.toThrow('falta el token');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('immutable-releases (CLI)', () => {
  it('prints usage with --help', () => {
    const { status, stdout } = runCli(['--help']);
    expect(status).toBe(0);
    expect(stdout).toContain('Usage:');
  });

  it('exits 2 without a token', () => {
    const { status, stderr } = runCli(['--check', '--repo', 'owner/repo']);
    expect(status).toBe(2);
    expect(stderr).toContain('Falta un token');
  });

  it('exits 2 without a valid repo', () => {
    const { status, stderr } = runCli(['--check', '--token', 't']);
    expect(status).toBe(2);
    expect(stderr).toContain('owner/repo');
  });
});
