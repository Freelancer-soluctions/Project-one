import crypto from 'node:crypto';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  REPORT_KIND,
  evaluateBaseline,
  evaluateIntegrity,
  evaluateLink,
  evaluatePerformanceGate,
  evaluateSoak,
  evaluateVerdict,
  extractZipEntries,
  fetchArtifactByRunId,
  fetchLatestSoakRunRecord,
} from './stage9-performance-verification.mjs';

const CLI = fileURLToPath(
  new URL('./stage9-performance-verification.mjs', import.meta.url)
);
const ROOT = path.resolve(path.dirname(CLI), '../..');
const TODAY = '2026-12-18';
const NOW = '2026-12-18T12:00:00.000Z';
const COMMIT = 'abc123def456';
const DIGEST =
  'sha256:1111111111111111111111111111111111111111111111111111111111111111';

const sha = (value) => crypto.createHash('sha256').update(value).digest('hex');

function makeMainBaseline(overrides = {}) {
  return {
    version: 1,
    kind: 'stage8-performance-baseline',
    thresholds: { p95Ms: 500, errorRate: 0.05 },
    ...overrides,
  };
}

function makeCandidateBaseline(overrides = {}) {
  return {
    version: 1,
    kind: 'stage8-performance-baseline',
    thresholds: { p95Ms: 450, errorRate: 0.04 },
    ...overrides,
  };
}

function makePerfVerdict(overrides = {}) {
  return {
    version: 1,
    kind: 'stage8-perf-verdict',
    status: 'PASS',
    verdict: 'PASS',
    warnOnly: false,
    sections: {
      load: { status: 'PASS' },
      spike: { status: 'PASS' },
      unexpected429: { status: 'PASS' },
      lighthouse: { status: 'PASS' },
      autoscaling: { status: 'N/A' },
    },
    ...overrides,
  };
}

function makeSoakRecord(overrides = {}) {
  return {
    version: 1,
    kind: 'perf-run-record',
    type: 'soak',
    digest: 'sha256:soakdigest',
    commit: 'soakcommit',
    versionLine: '1.2',
    environment: 'staging',
    runner: 'runner',
    date: '2026-12-10T03:00:00.000Z',
    verdict: 'PASS',
    verdictStatus: 'PASS',
    files: {},
    baselineSha256: null,
    ...overrides,
  };
}

function fixture(overrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stage9-perf-'));
  const summaryText = JSON.stringify({
    metrics: { http_req_duration: { values: { 'p(95)': 200 } } },
  });
  const verdictText = JSON.stringify(
    makePerfVerdict(overrides.verdictOverrides ?? {}),
    null,
    2
  );
  const baselineText = JSON.stringify(
    makeCandidateBaseline(overrides.baselineOverrides ?? {}),
    null,
    2
  );
  const runRecordText = JSON.stringify(
    overrides.runRecord ?? {
      version: 1,
      kind: 'perf-run-record',
      type: 'load',
      digest: DIGEST,
      commit: COMMIT,
      versionLine: '1.2',
      environment: 'staging',
      runner: 'ubuntu-latest',
      date: '2026-12-17T10:00:00.000Z',
      verdict: 'PASS',
      verdictStatus: 'PASS',
      files: {},
      baselineSha256: sha(baselineText),
      cpu: { generatorCpuPct: 35, droppedIterations: 0 },
      perfVerdict: {
        verdict: 'PASS',
        sections: { load: 'PASS', spike: 'PASS', unexpected429: 'PASS' },
      },
    },
    null,
    2
  );
  const summaryPath = path.join(dir, 'summary.json');
  const verdictPath = path.join(dir, 'perf-verdict.json');
  const baselinePath = path.join(dir, 'baseline.json');
  const recordPath = path.join(dir, 'perf-run-record.json');
  fs.writeFileSync(summaryPath, summaryText);
  fs.writeFileSync(verdictPath, verdictText);
  fs.writeFileSync(baselinePath, baselineText);
  fs.writeFileSync(recordPath, runRecordText);

  const record = JSON.parse(runRecordText);
  if (!overrides.runRecord) {
    record.files = {
      'summary.json': sha(summaryText),
      'perf-verdict.json': sha(verdictText),
      'baseline.json': sha(baselineText),
    };
    fs.writeFileSync(recordPath, JSON.stringify(record, null, 2));
  }

  const mainBaselinePath = path.join(dir, 'main-baseline.json');
  fs.writeFileSync(
    mainBaselinePath,
    JSON.stringify(overrides.mainBaseline ?? makeMainBaseline(), null, 2)
  );
  const soakPath = path.join(dir, 'soak-record.json');
  fs.writeFileSync(
    soakPath,
    JSON.stringify(overrides.soakRecord ?? makeSoakRecord(), null, 2)
  );

  const input = {
    runRecord: record,
    runRecordPath: recordPath,
    inputDirs: [dir],
    candidateCommit: COMMIT,
    candidateDigest: DIGEST,
    perfVerdict: JSON.parse(verdictText),
    candidateBaseline: JSON.parse(baselineText),
    candidateBaselinePath: baselinePath,
    mainBaseline: JSON.parse(fs.readFileSync(mainBaselinePath, 'utf8')),
    mode: 'auto',
    soakRecord: overrides.soakRecord ?? makeSoakRecord(),
    versionLine: '1.2',
    today: TODAY,
    now: NOW,
    soakMaxAgeDays: 30,
    ...(overrides.input ?? {}),
  };
  return {
    dir,
    recordPath,
    verdictPath,
    baselinePath,
    summaryPath,
    mainBaselinePath,
    soakPath,
    input,
  };
}

function runCli(args, env = {}) {
  try {
    return {
      status: 0,
      stdout: execFileSync(process.execPath, [CLI, ...args], {
        stdio: 'pipe',
        encoding: 'utf8',
        env: { ...process.env, ...env },
      }),
      stderr: '',
    };
  } catch (error) {
    return {
      status: error.status ?? 1,
      stdout: String(error.stdout ?? ''),
      stderr: String(error.stderr ?? ''),
    };
  }
}

function makeZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const data = Buffer.from(entry.data, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(0, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(0, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length + data.length;
  }
  const centralBuffer = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuffer, eocd]);
}

function response({
  ok = true,
  status = 200,
  json = null,
  buffer = null,
} = {}) {
  return {
    ok,
    status,
    async json() {
      return json;
    },
    async arrayBuffer() {
      return buffer
        ? buffer.buffer.slice(
            buffer.byteOffset,
            buffer.byteOffset + buffer.length
          )
        : new ArrayBuffer(0);
    },
  };
}

describe('stage9-performance-verification — integrity', () => {
  it('passes when every run record hash and baselineSha256 matches', () => {
    const { input } = fixture();
    const result = evaluateIntegrity({
      runRecord: input.runRecord,
      inputDirs: input.inputDirs,
      recordPath: input.runRecordPath,
    });
    expect(result.status).toBe('PASS');
    expect(result.files.every((file) => file.status === 'OK')).toBe(true);
    expect(result.baseline.status).toBe('OK');
    expect(result.recordSha256).toBe(sha(fs.readFileSync(input.runRecordPath)));
  });

  it('fails when a file hash differs from the run record', () => {
    const { input, summaryPath } = fixture();
    fs.writeFileSync(summaryPath, '{"tampered":true}');
    const result = evaluateIntegrity({
      runRecord: input.runRecord,
      inputDirs: input.inputDirs,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain(
      'SHA-256 mismatch para summary.json'
    );
  });

  it('fails when a file listed in the run record is missing', () => {
    const { input, verdictPath } = fixture();
    fs.rmSync(verdictPath);
    const result = evaluateIntegrity({
      runRecord: input.runRecord,
      inputDirs: input.inputDirs,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain(
      'archivo del run record ausente: perf-verdict.json'
    );
  });

  it('fails when baseline.json does not match baselineSha256', () => {
    const { input, baselinePath } = fixture();
    fs.writeFileSync(
      baselinePath,
      JSON.stringify(
        makeCandidateBaseline({ thresholds: { p95Ms: 900, errorRate: 0.2 } })
      )
    );
    const result = evaluateIntegrity({
      runRecord: input.runRecord,
      inputDirs: input.inputDirs,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain(
      'SHA-256 de baseline.json mismatch'
    );
  });
});

describe('stage9-performance-verification — availability (fail-closed)', () => {
  it('fails closed on expired artifact when fetching by run-id', async () => {
    const zip = makeZip([{ name: 'perf-run-record.json', data: '{}' }]);
    const fetchImpl = async (url) => {
      if (url.includes('/artifacts')) {
        return response({
          json: {
            artifacts: [
              {
                id: 1,
                name: 'evidence-performance-load-gate-99',
                expired: true,
                digest: `sha256:${sha(zip)}`,
                archive_download_url: 'https://example.test/archive.zip',
              },
            ],
          },
        });
      }
      return response({ buffer: zip });
    };
    await expect(
      fetchArtifactByRunId({
        repository: 'acme/project',
        runId: '99',
        token: 'tok',
        fetchImpl,
      })
    ).rejects.toThrow(/artifact expired/);
  });

  it('requires a token with actions:read to fetch by run-id', async () => {
    await expect(
      fetchArtifactByRunId({
        repository: 'acme/project',
        runId: '1',
        token: '',
      })
    ).rejects.toThrow(/token de GitHub ausente/);
  });

  it('downloads an artifact by run-id, verifies digest and extracts files', async () => {
    const zip = makeZip([
      { name: 'perf-run-record.json', data: '{"kind":"perf-run-record"}' },
      { name: 'baseline.json', data: '{}' },
    ]);
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stage9-perf-art-'));
    const fetchImpl = async (url) => {
      if (url.includes('/artifacts')) {
        return response({
          json: {
            artifacts: [
              {
                id: 7,
                name: 'evidence-performance-load-gate-123',
                expired: false,
                size_in_bytes: zip.length,
                digest: `sha256:${sha(zip)}`,
                archive_download_url: 'https://example.test/archive.zip',
              },
            ],
          },
        });
      }
      return response({ buffer: zip });
    };
    const result = await fetchArtifactByRunId({
      repository: 'acme/project',
      runId: '123',
      token: 'tok',
      fetchImpl,
      outDir,
    });
    expect(result.artifact.id).toBe(7);
    expect(result.entries).toEqual(['perf-run-record.json', 'baseline.json']);
    expect(fs.existsSync(path.join(outDir, 'perf-run-record.json'))).toBe(true);
  });
});

describe('stage9-performance-verification — exact link', () => {
  it('passes when commit and digest match the candidate', () => {
    const result = evaluateLink({
      runRecord: { commit: COMMIT, digest: DIGEST },
      candidateCommit: COMMIT,
      candidateDigest: DIGEST,
    });
    expect(result.status).toBe('PASS');
  });

  it('fails when commit or digest differs from the candidate', () => {
    const result = evaluateLink({
      runRecord: { commit: 'other', digest: 'sha256:aaaa' },
      candidateCommit: COMMIT,
      candidateDigest: DIGEST,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('commit del run record');
    expect(result.errors.join(' ')).toContain('digest del run record');
  });

  it('fails closed when the candidate context is missing', () => {
    const result = evaluateLink({
      runRecord: { commit: COMMIT, digest: DIGEST },
      candidateCommit: '',
      candidateDigest: '',
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('candidate-commit ausente');
    expect(result.errors.join(' ')).toContain('candidate-digest ausente');
  });
});

describe('stage9-performance-verification — soak recency', () => {
  it('passes with a recent successful soak from the same version line', () => {
    const result = evaluateSoak({
      soakRecord: makeSoakRecord(),
      versionLine: '1.2',
      today: TODAY,
      maxAgeDays: 30,
    });
    expect(result.status).toBe('PASS');
    expect(result.ageDays).toBe(8);
  });

  it('fails when the last soak is too old', () => {
    const result = evaluateSoak({
      soakRecord: makeSoakRecord({ date: '2026-10-01T03:00:00.000Z' }),
      versionLine: '1.2',
      today: TODAY,
      maxAgeDays: 30,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('soak vencido');
  });

  it('fails when the soak is from another version line', () => {
    const result = evaluateSoak({
      soakRecord: makeSoakRecord({ versionLine: '1.1' }),
      versionLine: '1.2',
      today: TODAY,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('línea de versión');
  });

  it('fails when the soak record is missing or not a successful soak', () => {
    expect(
      evaluateSoak({ soakRecord: null, versionLine: '1.2', today: TODAY })
        .status
    ).toBe('FAIL');
    const failed = evaluateSoak({
      soakRecord: makeSoakRecord({ verdict: 'FAIL' }),
      versionLine: '1.2',
      today: TODAY,
    });
    expect(failed.status).toBe('FAIL');
    expect(failed.errors.join(' ')).toContain('último soak no fue exitoso');
  });

  it('fetches the latest successful soak record from GitHub Actions', async () => {
    const zip = makeZip([
      { name: 'perf-run-record.json', data: JSON.stringify(makeSoakRecord()) },
    ]);
    const fetchImpl = async (url) => {
      if (url.includes('/runs?')) {
        return response({ json: { workflow_runs: [{ id: 555 }] } });
      }
      if (url.includes('/runs/555/artifacts')) {
        return response({
          json: {
            artifacts: [
              {
                id: 9,
                name: 'evidence-performance-soak-555',
                expired: false,
                digest: `sha256:${sha(zip)}`,
                archive_download_url: 'https://example.test/soak.zip',
              },
            ],
          },
        });
      }
      return response({ buffer: zip });
    };
    const result = await fetchLatestSoakRunRecord({
      repository: 'acme/project',
      token: 'tok',
      fetchImpl,
    });
    expect(result.record.type).toBe('soak');
    expect(result.source.runId).toBe('555');
  });

  it('fails closed when soak artifacts expired', async () => {
    const fetchImpl = async (url) => {
      if (url.includes('/runs?')) {
        return response({ json: { workflow_runs: [{ id: 556 }] } });
      }
      return response({
        json: {
          artifacts: [
            {
              id: 10,
              name: 'evidence-performance-soak-556',
              expired: true,
              archive_download_url: 'https://example.test/soak.zip',
            },
          ],
        },
      });
    };
    await expect(
      fetchLatestSoakRunRecord({
        repository: 'acme/project',
        token: 'tok',
        fetchImpl,
      })
    ).rejects.toThrow(/artifact expired/);
  });
});

describe('stage9-performance-verification — baseline not loosened', () => {
  it('passes when candidate thresholds are equal or stricter than main', () => {
    const result = evaluateBaseline({
      candidateBaseline: makeCandidateBaseline(),
      mainBaseline: makeMainBaseline(),
    });
    expect(result.status).toBe('PASS');
  });

  it('fails when a threshold is loosened against main', () => {
    const result = evaluateBaseline({
      candidateBaseline: makeCandidateBaseline({
        thresholds: { p95Ms: 800, errorRate: 0.1 },
      }),
      mainBaseline: makeMainBaseline(),
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('p95Ms 800 > main 500');
    expect(result.errors.join(' ')).toContain('errorRate 0.1 > main 0.05');
  });

  it('fails closed when the main baseline is missing or invalid', () => {
    const result = evaluateBaseline({
      candidateBaseline: makeCandidateBaseline(),
      mainBaseline: null,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('baseline.json de main');
  });
});

describe('stage9-performance-verification — verdict', () => {
  it('passes when blocking sections pass', () => {
    const result = evaluateVerdict({
      perfVerdict: makePerfVerdict(),
      runRecord: { verdict: 'PASS' },
      mode: 'auto',
    });
    expect(result.status).toBe('PASS');
  });

  it('fails when load, spike or unexpected429 reports FAIL', () => {
    for (const section of ['load', 'spike', 'unexpected429']) {
      const verdict = makePerfVerdict({
        sections: {
          load: { status: 'PASS' },
          spike: { status: 'PASS' },
          unexpected429: { status: 'PASS' },
          [section]: { status: 'FAIL' },
        },
      });
      const result = evaluateVerdict({
        perfVerdict: verdict,
        runRecord: { verdict: 'FAIL' },
        mode: 'auto',
      });
      expect(result.status, section).toBe('FAIL');
      expect(result.errors.join(' ')).toContain(section);
    }
  });

  it('respects WARN-ONLY according to the configured mode', () => {
    const verdict = makePerfVerdict({
      status: 'WARN-ONLY',
      verdict: 'WARN-ONLY',
      warnOnly: true,
      sections: {
        load: { status: 'WARN-ONLY' },
        spike: { status: 'PASS' },
        unexpected429: { status: 'PASS' },
      },
    });
    expect(
      evaluateVerdict({
        perfVerdict: verdict,
        runRecord: { verdict: 'WARN-ONLY' },
        mode: 'auto',
      }).status
    ).toBe('PASS');
    expect(
      evaluateVerdict({
        perfVerdict: verdict,
        runRecord: { verdict: 'WARN-ONLY' },
        mode: 'warn-only',
      }).status
    ).toBe('PASS');
    expect(
      evaluateVerdict({
        perfVerdict: verdict,
        runRecord: { verdict: 'WARN-ONLY' },
        mode: 'blocking',
      }).status
    ).toBe('FAIL');
  });

  it('fails closed when perf-verdict is missing', () => {
    const result = evaluateVerdict({
      perfVerdict: null,
      runRecord: {},
      mode: 'auto',
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('perf-verdict.json ausente');
  });
});

describe('stage9-performance-verification — full gate and CLI', () => {
  it('emits PASS with a reference to the record for a valid fixture', () => {
    const { input } = fixture();
    const report = evaluatePerformanceGate(input);
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.reference.commit).toBe(COMMIT);
    expect(report.reference.digest).toBe(DIGEST);
    expect(report.reference.recordSha256).toBeTruthy();
  });

  it('CLI PASS exit 0 writes report and GITHUB_OUTPUT', () => {
    const { dir, verdictPath, baselinePath, mainBaselinePath, soakPath } =
      fixture();
    const outPath = path.join(dir, 'report.json');
    const outputFile = path.join(dir, 'github-output.txt');
    const result = runCli(
      [
        '--input',
        dir,
        '--perf-verdict',
        verdictPath,
        '--candidate-baseline',
        baselinePath,
        '--main-baseline',
        mainBaselinePath,
        '--soak-record',
        soakPath,
        '--candidate-commit',
        COMMIT,
        '--candidate-digest',
        DIGEST,
        '--version-line',
        '1.2',
        '--today',
        TODAY,
        '--now',
        NOW,
        '--out',
        outPath,
      ],
      { GITHUB_OUTPUT: outputFile }
    );
    expect(result.status).toBe(0);
    const report = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    expect(report.verdict).toBe('PASS');
    expect(fs.readFileSync(outputFile, 'utf8')).toContain('verdict=PASS');
  });

  it('CLI fails on a tampered record and on a missing record (exit 1)', () => {
    const {
      dir,
      summaryPath,
      verdictPath,
      baselinePath,
      mainBaselinePath,
      soakPath,
    } = fixture();
    fs.writeFileSync(summaryPath, '{"tampered":true}');
    const tamperedOut = path.join(dir, 'tampered.json');
    const tampered = runCli([
      '--input',
      dir,
      '--perf-verdict',
      verdictPath,
      '--candidate-baseline',
      baselinePath,
      '--main-baseline',
      mainBaselinePath,
      '--soak-record',
      soakPath,
      '--candidate-commit',
      COMMIT,
      '--candidate-digest',
      DIGEST,
      '--version-line',
      '1.2',
      '--today',
      TODAY,
      '--out',
      tamperedOut,
    ]);
    expect(tampered.status).toBe(1);
    const report = JSON.parse(fs.readFileSync(tamperedOut, 'utf8'));
    expect(report.verdict).toBe('FAIL');
    expect(report.errors.join(' ')).toContain('SHA-256 mismatch');

    const missingOut = path.join(dir, 'missing.json');
    const missing = runCli([
      '--run-record',
      path.join(dir, 'does-not-exist.json'),
      '--main-baseline',
      mainBaselinePath,
      '--soak-record',
      soakPath,
      '--candidate-commit',
      COMMIT,
      '--candidate-digest',
      DIGEST,
      '--version-line',
      '1.2',
      '--today',
      TODAY,
      '--out',
      missingOut,
    ]);
    expect(missing.status).toBe(1);
    const missingReport = JSON.parse(fs.readFileSync(missingOut, 'utf8'));
    expect(missingReport.verdict).toBe('FAIL');
    expect(missingReport.errors.join(' ')).toContain('artifact expired');
  });

  it('extracts ZIP entries and ignores path traversal', () => {
    const zip = makeZip([
      { name: '../evil.txt', data: 'x' },
      { name: 'nested/perf-run-record.json', data: '{}' },
    ]);
    const entries = extractZipEntries(zip);
    expect(entries.map((entry) => entry.name)).toContain(
      'nested/perf-run-record.json'
    );
    expect(entries.some((entry) => entry.name.includes('..'))).toBe(false);
  });
});

describe('stage9-performance-verification — workflow wiring', () => {
  it('wires the job in deploy.yml and the stage9-performance aggregator', () => {
    const deploy = parse(
      fs.readFileSync(path.join(ROOT, '.github/workflows/deploy.yml'), 'utf8')
    );
    const job = deploy.jobs['cd-stage9-performance-verification'];
    expect(job).toBeTruthy();
    expect(job.needs).toEqual(['deploy-staging', 'stage8-complete']);
    expect(String(job.if)).toContain('always()');
    expect(job.permissions.actions).toBe('read');
    const text = JSON.stringify(job);
    expect(text).toContain('stage9-performance-verification.mjs');
    expect(text).toContain('evidence-performance-*-${{ github.run_id }}');
    expect(text).toContain('evidence-stage9-performance-verification-');
    expect(text).toContain('candidate-commit');
    expect(text).toContain('candidate-digest');
    expect(deploy.jobs['stage9-performance'].needs).toEqual([
      'cd-stage9-performance-verification',
    ]);
  });
});
