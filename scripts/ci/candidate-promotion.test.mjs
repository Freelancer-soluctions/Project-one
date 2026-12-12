import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  candidateTag,
  verifyCandidateManifest,
} from './candidate-promotion.mjs';

const SCRIPT = fileURLToPath(
  new URL('./candidate-promotion.mjs', import.meta.url)
);

const INDEX = `sha256:${'a'.repeat(64)}`;
const OTHER = `sha256:${'b'.repeat(64)}`;

function manifest(digest = INDEX) {
  return {
    schemaVersion: 2,
    mediaType: 'application/vnd.oci.image.index.v1+json',
    manifests: [{ digest: `sha256:${'c'.repeat(64)}` }],
    digest,
  };
}

describe('candidateTag', () => {
  it('deriva candidate-sha-<7> del commit', () => {
    expect(candidateTag('0123456789abcdef0123456789abcdef01234567')).toBe(
      'candidate-sha-0123456'
    );
  });

  it('normaliza mayúsculas', () => {
    expect(candidateTag('ABCDEF0123456')).toBe('candidate-sha-abcdef0');
  });

  it('rechaza SHA inválidos', () => {
    expect(candidateTag('abc')).toBeNull();
    expect(candidateTag('zzzzzzz')).toBeNull();
    expect(candidateTag(null)).toBeNull();
  });
});

describe('verifyCandidateManifest', () => {
  it('acepta el candidato que apunta al indexDigest escaneado', () => {
    const result = verifyCandidateManifest({
      candidateManifest: manifest(),
      expectedDigest: INDEX,
      tag: 'candidate-sha-0123456',
    });

    expect(result).toEqual({ ok: true, errors: [], digest: INDEX });
  });

  it('falla cerrado si el tag fue sobrescrito (mismatch)', () => {
    const result = verifyCandidateManifest({
      candidateManifest: manifest(OTHER),
      expectedDigest: INDEX,
      tag: 'candidate-sha-0123456',
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('CANDIDATE MISMATCH');
  });

  it('falla cerrado si el manifiesto no expone digest', () => {
    const result = verifyCandidateManifest({
      candidateManifest: {},
      expectedDigest: INDEX,
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('digest válido');
  });

  it('rechaza un indexDigest esperado inválido', () => {
    const result = verifyCandidateManifest({
      candidateManifest: manifest(),
      expectedDigest: 'not-a-digest',
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('indexDigest esperado');
  });
});

describe('candidate-promotion (CLI)', () => {
  function writeManifest(value) {
    const dir = mkdtempSync(path.join(tmpdir(), 'candidate-promotion-'));
    const file = path.join(dir, 'manifest.json');
    writeFileSync(file, JSON.stringify(value), 'utf8');
    return file;
  }

  it('sale 0 e imprime el digest cuando el candidato coincide', () => {
    const stdout = execFileSync(
      process.execPath,
      [
        SCRIPT,
        '--manifest-json',
        writeManifest(manifest()),
        '--expected-digest',
        INDEX,
        '--tag',
        'candidate-sha-0123456',
      ],
      { stdio: 'pipe', encoding: 'utf8' }
    );

    expect(stdout.trim()).toBe(INDEX);
  });

  it('sale 1 ante un mismatch de digest', () => {
    let status = 0;
    let stderr = '';
    try {
      execFileSync(
        process.execPath,
        [
          SCRIPT,
          '--manifest-json',
          writeManifest(manifest(OTHER)),
          '--expected-digest',
          INDEX,
        ],
        { stdio: 'pipe', encoding: 'utf8' }
      );
    } catch (error) {
      status = error.status;
      stderr = error.stderr ?? '';
    }

    expect(status).toBe(1);
    expect(stderr).toContain('CANDIDATE MISMATCH');
  });
});
