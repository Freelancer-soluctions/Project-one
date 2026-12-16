import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  evaluateAttestationVerify,
  normalizeVerifications,
  REQUIRED_ATTESTATIONS,
} from './attestation-verify.mjs';

const SCRIPT = new URL(
  './attestation-verify.mjs',
  import.meta.url
).pathname.replace(/^\/([A-Z]:)/, '$1');

const ok = (predicateType) => ({
  predicateType,
  conclusion: 'success',
  status: 'completed',
});
const fail = (predicateType, conclusion = 'failure') => ({
  predicateType,
  conclusion,
  status: 'completed',
});

describe('attestation-verify (evaluateAttestationVerify)', () => {
  it('passes when all 3 attestations succeed', () => {
    const verifications = [
      ok(null),
      ok('https://spdx.dev/Document/v2.3'),
      ok('https://cyclonedx.org/bom/v1'),
    ];
    const r = evaluateAttestationVerify({ verifications });
    expect(r.ok).toBe(true);
    expect(r.missing).toEqual([]);
    expect(r.failed).toEqual([]);
  });

  it('fails when provenance is missing (fail-closed)', () => {
    const verifications = [
      ok('https://spdx.dev/Document/v2.3'),
      ok('https://cyclonedx.org/bom/v1'),
    ];
    const r = evaluateAttestationVerify({ verifications });
    expect(r.ok).toBe(false);
    expect(r.missing).toContain('provenance');
  });

  it('fails when SPDX SBOM fails', () => {
    const verifications = [
      ok(null),
      fail('https://spdx.dev/Document/v2.3'),
      ok('https://cyclonedx.org/bom/v1'),
    ];
    const r = evaluateAttestationVerify({ verifications });
    expect(r.ok).toBe(false);
    expect(r.failed.some((f) => f.startsWith('sbom-spdx'))).toBe(true);
  });

  it('fails when CycloneDX SBOM fails', () => {
    const verifications = [
      ok(null),
      ok('https://spdx.dev/Document/v2.3'),
      fail('https://cyclonedx.org/bom/v1'),
    ];
    const r = evaluateAttestationVerify({ verifications });
    expect(r.ok).toBe(false);
    expect(r.failed.some((f) => f.startsWith('sbom-cyclonedx'))).toBe(true);
  });

  it('fails when all missing', () => {
    const r = evaluateAttestationVerify({ verifications: [] });
    expect(r.ok).toBe(false);
    expect(r.missing).toHaveLength(3);
  });

  it('treats pending status as not success', () => {
    const verifications = [
      { predicateType: null, conclusion: 'neutral', status: 'completed' },
      ok('https://spdx.dev/Document/v2.3'),
      ok('https://cyclonedx.org/bom/v1'),
    ];
    const r = evaluateAttestationVerify({ verifications });
    expect(r.ok).toBe(false);
  });

  // Negative tests (G1 2.6): escenarios de gh attestation verify que deben fallar
  it('negative: wrong signer-workflow -> fail', () => {
    const verifications = [
      fail(null, 'failure'),
      ok('https://spdx.dev/Document/v2.3'),
      ok('https://cyclonedx.org/bom/v1'),
    ];
    const r = evaluateAttestationVerify({ verifications });
    expect(r.ok).toBe(false);
    expect(r.failed.some((f) => f.startsWith('provenance'))).toBe(true);
  });

  it('negative: self-hosted runner attestation -> fail', () => {
    const verifications = [
      fail(null, 'failure'),
      ok('https://spdx.dev/Document/v2.3'),
      ok('https://cyclonedx.org/bom/v1'),
    ];
    const r = evaluateAttestationVerify({ verifications });
    expect(r.ok).toBe(false);
  });

  it('negative: missing SPDX SBOM attestation -> fail (fail-closed)', () => {
    const verifications = [ok(null), ok('https://cyclonedx.org/bom/v1')];
    const r = evaluateAttestationVerify({ verifications });
    expect(r.ok).toBe(false);
    expect(r.missing).toContain('sbom-spdx');
  });

  it('negative: missing CycloneDX SBOM attestation -> fail (fail-closed)', () => {
    const verifications = [ok(null), ok('https://spdx.dev/Document/v2.3')];
    const r = evaluateAttestationVerify({ verifications });
    expect(r.ok).toBe(false);
    expect(r.missing).toContain('sbom-cyclonedx');
  });

  it('normalizeVerifications accepts array directly', () => {
    const arr = [ok(null)];
    expect(normalizeVerifications(arr)).toBe(arr);
  });

  it('normalizeVerifications extracts verifications key', () => {
    const arr = [ok(null)];
    expect(normalizeVerifications({ verifications: arr })).toBe(arr);
  });

  it('normalizeVerifications throws on invalid payload', () => {
    expect(() => normalizeVerifications({})).toThrow();
  });

  it('REQUIRED_ATTESTATIONS has 3 entries', () => {
    expect(REQUIRED_ATTESTATIONS).toHaveLength(3);
  });
});

describe('attestation-verify (CLI)', () => {
  const write = (value) => {
    const dir = mkdtempSync(join(tmpdir(), 'attest-'));
    const file = join(dir, 'verifications.json');
    writeFileSync(file, JSON.stringify(value), 'utf8');
    return file;
  };

  it('exits 0 when all attestations succeed', () => {
    const file = write([
      ok(null),
      ok('https://spdx.dev/Document/v2.3'),
      ok('https://cyclonedx.org/bom/v1'),
    ]);
    const stdout = execFileSync(
      process.execPath,
      [SCRIPT, '--verifications', file],
      {
        stdio: 'pipe',
        encoding: 'utf8',
      }
    );
    expect(stdout).toContain('Attestations verificadas');
  });

  it('exits 1 when an attestation is missing', () => {
    const file = write([ok(null), ok('https://spdx.dev/Document/v2.3')]);
    let thrown = false;
    try {
      execFileSync(process.execPath, [SCRIPT, '--verifications', file], {
        stdio: 'pipe',
      });
    } catch (e) {
      thrown = true;
      expect(e.status).toBe(1);
    }
    expect(thrown).toBe(true);
  });

  it('exits 1 on invalid payload', () => {
    const dir = mkdtempSync(join(tmpdir(), 'attest-'));
    const file = join(dir, 'bad.json');
    writeFileSync(file, '{not json', 'utf8');
    let thrown = false;
    try {
      execFileSync(process.execPath, [SCRIPT, '--verifications', file], {
        stdio: 'pipe',
      });
    } catch (e) {
      thrown = true;
      expect(e.status).toBe(1);
    }
    expect(thrown).toBe(true);
  });
});
