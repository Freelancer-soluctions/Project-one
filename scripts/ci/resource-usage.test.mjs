import fs, { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  NOT_AVAILABLE,
  buildResourceObservation,
  parseCpuMillicores,
  parseKubectlTop,
  parseMemoryMiB,
} from './resource-usage.mjs';

const CLI = fileURLToPath(new URL('./resource-usage.mjs', import.meta.url));
const deploy = parse(
  readFileSync(
    new URL('../../.github/workflows/deploy.yml', import.meta.url),
    'utf8'
  )
);

const TOP_SAMPLE = `NAME                     CPU(cores)   MEMORY(bytes)
api-7d9c8f6b5-abcde      12m          128Mi
api-7d9c8f6b5-fghij      250m         1Gi
worker-0                 1            512Mi
`;

describe('resource usage parsing', () => {
  it('parses CPU units to millicores', () => {
    expect(parseCpuMillicores('12m')).toBe(12);
    expect(parseCpuMillicores('1')).toBe(1000);
    expect(parseCpuMillicores('250000u')).toBe(250);
    expect(parseCpuMillicores('<unknown>')).toBeNull();
    expect(parseCpuMillicores('bad')).toBeNull();
  });

  it('parses memory units to MiB', () => {
    expect(parseMemoryMiB('128Mi')).toBe(128);
    expect(parseMemoryMiB('1Gi')).toBe(1024);
    expect(parseMemoryMiB('512Ki')).toBe(0.5);
    expect(parseMemoryMiB('')).toBeNull();
  });

  it('parses kubectl top pods output and skips header/unknown rows', () => {
    const rows = parseKubectlTop(`${TOP_SAMPLE}<unknown>   0m   0Mi\n`);
    expect(rows).toEqual([
      { pod: 'api-7d9c8f6b5-abcde', cpuMillicores: 12, memoryMiB: 128 },
      { pod: 'api-7d9c8f6b5-fghij', cpuMillicores: 250, memoryMiB: 1024 },
      { pod: 'worker-0', cpuMillicores: 1000, memoryMiB: 512 },
    ]);
  });
});

describe('resource usage observation (no gate)', () => {
  it('aggregates min/max/avg per pod across samples', () => {
    const first = parseKubectlTop(TOP_SAMPLE);
    const second = parseKubectlTop(
      'api-7d9c8f6b5-abcde 20m 160Mi\napi-7d9c8f6b5-fghij 300m 1Gi\nworker-0 500m 512Mi\n'
    );
    const report = buildResourceObservation({
      samples: [first, second],
      generatedAt: '2026-01-15T12:00:00.000Z',
    });
    expect(report.observationOnly).toBe(true);
    expect(report.gate).toBe('none');
    expect(report.thresholds).toBeNull();
    expect(report.samples).toBe(2);
    expect(report.pods['api-7d9c8f6b5-abcde'].cpuMillicores).toEqual({
      min: 12,
      max: 20,
      avg: 16,
      samples: 2,
    });
    expect(report.pods['api-7d9c8f6b5-abcde'].memoryMiB).toEqual({
      min: 128,
      max: 160,
      avg: 144,
      samples: 2,
    });
    expect(report.pods['worker-0'].cpuMillicores).toEqual({
      min: 500,
      max: 1000,
      avg: 750,
      samples: 2,
    });
  });

  it('records I/O, pools and FDs as "no disponible" when Prometheus is absent', () => {
    const report = buildResourceObservation({
      samples: [parseKubectlTop(TOP_SAMPLE)],
      prometheus: null,
    });
    expect(report.extra).toEqual({
      prometheus: NOT_AVAILABLE,
      io: NOT_AVAILABLE,
      pools: NOT_AVAILABLE,
      fds: NOT_AVAILABLE,
    });
    expect(report.extra.io).toBe('no disponible');
  });

  it('records Prometheus metrics only when present; missing keys stay "no disponible"', () => {
    const report = buildResourceObservation({
      samples: [],
      prometheus: { available: true, io: 12.5, pools: 4, fds: 80 },
    });
    expect(report.extra).toEqual({
      prometheus: 'available',
      io: 12.5,
      pools: 4,
      fds: 80,
    });
    const partial = buildResourceObservation({
      samples: [],
      prometheus: { available: true, io: 3 },
    });
    expect(partial.extra.io).toBe(3);
    expect(partial.extra.pools).toBe('no disponible');
    expect(partial.extra.fds).toBe('no disponible');
  });

  it('handles empty samples without failing (observation only)', () => {
    const report = buildResourceObservation({ samples: [] });
    expect(report.pods).toEqual({});
    expect(report.samples).toBe(0);
    expect(report.gate).toBe('none');
  });

  it('CLI writes the artifact and exits 0 with and without Prometheus', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'res-usage-'));
    const samplesDir = path.join(dir, 'samples');
    fs.mkdirSync(samplesDir, { recursive: true });
    fs.writeFileSync(path.join(samplesDir, 'top-001.txt'), TOP_SAMPLE);
    const out = path.join(dir, 'resource-usage.json');

    execFileSync(
      process.execPath,
      [CLI, '--samples-dir', samplesDir, '--out', out],
      { stdio: 'pipe' }
    );
    const withoutProm = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(withoutProm.kind).toBe('stage8-resource-usage');
    expect(Object.keys(withoutProm.pods)).toHaveLength(3);
    expect(withoutProm.extra.io).toBe('no disponible');

    const promPath = path.join(dir, 'prom.json');
    fs.writeFileSync(
      promPath,
      JSON.stringify({ available: true, io: 1, pools: 2, fds: 3 })
    );
    execFileSync(
      process.execPath,
      [
        CLI,
        '--samples-dir',
        samplesDir,
        '--out',
        out,
        '--prometheus',
        promPath,
      ],
      { stdio: 'pipe' }
    );
    const withProm = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(withProm.extra).toEqual({
      prometheus: 'available',
      io: 1,
      pools: 2,
      fds: 3,
    });

    // Sin muestras el CLI sigue saliendo 0 (no gate).
    execFileSync(
      process.execPath,
      [CLI, '--samples-dir', path.join(dir, 'missing'), '--out', out],
      { stdio: 'pipe' }
    );
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).samples).toBe(0);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('resource usage workflow wiring', () => {
  const jobName = 'performance-resource-usage-observation';
  const job = deploy.jobs[jobName];

  it('runs after green Stage 7 and deploy-staging, serialized in deploy-staging', () => {
    expect(job).toBeTruthy();
    expect(job.needs).toEqual(
      expect.arrayContaining(['stage7-complete', 'deploy-staging'])
    );
    expect(String(job.if)).toContain(
      "needs.stage7-complete.result == 'success'"
    );
    expect(String(job.if)).not.toContain('always()');
    expect(job.concurrency).toMatchObject({
      group: 'deploy-staging',
      'cancel-in-progress': false,
    });
  });

  it('samples CPU/memory via metrics-server and uploads the artifact', () => {
    const text = JSON.stringify(job);
    expect(text).toContain('kubectl top pods');
    expect(text).toContain('scripts/ci/resource-usage.mjs');
    expect(text).toContain('evidence-performance-resource-usage-');
    const upload = job.steps.find((step) =>
      String(step.with?.name ?? '').includes(
        'evidence-performance-resource-usage-'
      )
    );
    expect(upload?.if).toBe('always()');
  });

  it('queries I/O, pools and FDs only when Prometheus is configured', () => {
    const text = JSON.stringify(job);
    expect(text).toContain('secrets.PROM_URL');
    expect(text).toContain('PROM_IO_QUERY');
    expect(text).toContain('PROM_POOLS_QUERY');
    expect(text).toContain('PROM_FDS_QUERY');
    expect(text).toContain("'no disponible'");
  });

  it('is observation only: no aggregate gate, no thresholds, not in stage8-performance-complete', () => {
    const aggregator = deploy.jobs['stage8-performance-complete'];
    expect(aggregator.needs).not.toContain(jobName);
    expect(JSON.stringify(job)).not.toContain('threshold');
    const source = readFileSync(
      new URL('./resource-usage.mjs', import.meta.url),
      'utf8'
    );
    expect(source).toContain("gate: 'none'");
    expect(source).toContain('thresholds: null');
    expect(source).toContain('process.exit(runCli');
  });
});
