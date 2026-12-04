import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  LABEL_KEYS,
  normalizeRevision,
  normalizeTimestamp,
  verifyImageMetadata,
} from './verify-image-metadata.mjs';

const SCRIPT = fileURLToPath(
  new URL('./verify-image-metadata.mjs', import.meta.url)
);

const SHA = 'a'.repeat(40);
const CREATED = '2026-12-03T18:00:00Z';

/** version.json tal como lo escribe `scripts/write-version.mjs`. */
const versionJson = (overrides = {}) => ({
  revision: SHA,
  created: '2026-12-03T18:00:00.000Z',
  ...overrides,
});

const labels = (overrides = {}) => ({
  [LABEL_KEYS.revision]: SHA,
  [LABEL_KEYS.created]: CREATED,
  [LABEL_KEYS.source]: 'https://github.com/acme/project',
  [LABEL_KEYS.version]: '1.4.2',
  ...overrides,
});

const expected = {
  revision: SHA,
  created: CREATED,
  source: 'https://github.com/acme/project',
};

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

function writeTemp(contents, name) {
  const dir = mkdtempSync(join(tmpdir(), 'oci-coherence-'));
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify(contents), 'utf8');
  return path;
}

describe('verify-image-metadata (normalización)', () => {
  it('normaliza ms y offsets a UTC con segundos y sufijo Z', () => {
    expect(normalizeTimestamp('2026-12-03T18:00:00.000Z')).toBe(CREATED);
    expect(normalizeTimestamp('2026-12-03T18:00:00Z')).toBe(CREATED);
    expect(normalizeTimestamp('2026-12-03T15:00:00-03:00')).toBe(CREATED);
    expect(normalizeTimestamp('2026-12-03T18:00:00.123456Z')).toBe(CREATED);
  });

  it('devuelve null para valores inválidos o vacíos', () => {
    expect(normalizeTimestamp('')).toBeNull();
    expect(normalizeTimestamp('no-es-fecha')).toBeNull();
    expect(normalizeTimestamp(undefined)).toBeNull();
    expect(normalizeTimestamp(42)).toBeNull();
  });

  it('normaliza el SHA a minúsculas y rechaza lo que no es SHA', () => {
    expect(normalizeRevision('A'.repeat(40))).toBe(SHA);
    expect(normalizeRevision('main')).toBeNull();
    expect(normalizeRevision('')).toBeNull();
    expect(normalizeRevision(null)).toBeNull();
  });
});

describe('verify-image-metadata (solo version.json, caso PR)', () => {
  it('pasa cuando version.json coincide con el commit', () => {
    const { errors, checks } = verifyImageMetadata({
      versionJson: versionJson(),
      expected,
    });

    expect(errors).toEqual([]);
    expect(checks.filter((c) => c.status === 'skipped')).toHaveLength(1);
    expect(checks.filter((c) => c.status === 'ok').length).toBeGreaterThan(0);
  });

  it('falla si la revision no es el commit', () => {
    const { errors } = verifyImageMetadata({
      versionJson: versionJson({ revision: 'b'.repeat(40) }),
      expected,
    });

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('version.json.revision');
  });

  it('falla si created no es la fecha del commit', () => {
    const { errors } = verifyImageMetadata({
      versionJson: versionJson({ created: '2026-12-02T00:00:00.000Z' }),
      expected,
    });

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('version.json.created');
  });

  it('falla si version.json no es un objeto', () => {
    for (const value of [null, [], 'x']) {
      const { errors } = verifyImageMetadata({ versionJson: value, expected });
      expect(errors.length).toBeGreaterThan(0);
    }
  });

  it('falla si los valores esperados son inválidos (fail-closed)', () => {
    const { errors } = verifyImageMetadata({
      versionJson: versionJson(),
      expected: { revision: '', created: 'ayer' },
    });

    expect(errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('expected.revision'),
        expect.stringContaining('expected.created'),
      ])
    );
  });
});

describe('verify-image-metadata (etiquetas OCI, imagen publicada)', () => {
  it('pasa cuando labels y version.json son coherentes con el commit', () => {
    const { errors } = verifyImageMetadata({
      versionJson: versionJson(),
      labels: labels(),
      expected,
    });

    expect(errors).toEqual([]);
  });

  it('detecta una label revision que no es el commit', () => {
    const { errors } = verifyImageMetadata({
      versionJson: versionJson(),
      labels: labels({ [LABEL_KEYS.revision]: 'c'.repeat(40) }),
      expected,
    });

    expect(errors.join('\n')).toContain('org.opencontainers.image.revision');
  });

  it('detecta una label created con otra fecha', () => {
    const { errors } = verifyImageMetadata({
      versionJson: versionJson(),
      labels: labels({ [LABEL_KEYS.created]: '2026-01-01T00:00:00Z' }),
      expected,
    });

    expect(errors.join('\n')).toContain('org.opencontainers.image.created');
  });

  it('exige la label source cuando se pasa la esperada', () => {
    const { errors } = verifyImageMetadata({
      versionJson: versionJson(),
      labels: labels({ [LABEL_KEYS.source]: 'https://github.com/otro/repo' }),
      expected,
    });

    expect(errors.join('\n')).toContain('org.opencontainers.image.source');
  });

  it('en releases compara la label version con el tag, no con package.json', () => {
    const ok = verifyImageMetadata({
      versionJson: versionJson(),
      labels: labels(),
      expected: { ...expected, version: '1.4.2' },
    });
    expect(ok.errors).toEqual([]);

    const bad = verifyImageMetadata({
      versionJson: versionJson(),
      labels: labels(),
      expected: { ...expected, version: '1.4.3' },
    });
    expect(bad.errors.join('\n')).toContain('org.opencontainers.image.version');
  });

  it('detecta incoherencia interna entre labels y version.json', () => {
    const { errors } = verifyImageMetadata({
      // revision del commit, pero la label dice otro commit: se reporta dos veces
      versionJson: versionJson(),
      labels: labels({ [LABEL_KEYS.revision]: 'd'.repeat(40) }),
      expected,
    });

    expect(errors.join('\n')).toContain(
      'version.json.revision == label revision'
    );
  });

  it('falla si faltan todas las labels (imagen sin metadata-action)', () => {
    const { errors } = verifyImageMetadata({
      versionJson: versionJson(),
      labels: {},
      expected,
    });

    expect(errors.length).toBeGreaterThanOrEqual(3);
  });
});

describe('verify-image-metadata (CLI)', () => {
  const versionPath = () => writeTemp(versionJson(), 'version.json');

  it('exige los argumentos obligatorios', () => {
    const { status, stderr } = runCli(['--revision', SHA]);
    expect(status).toBe(1);
    expect(stderr).toContain('Faltan argumentos obligatorios');
  });

  it('exits 0 sin labels y 1 con labels incoherentes', () => {
    const ok = runCli([
      '--version-json',
      versionPath(),
      '--revision',
      SHA,
      '--created',
      CREATED,
    ]);
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain('Coherencia OCI/version.json verificada');

    const bad = runCli([
      '--version-json',
      versionPath(),
      '--labels-json',
      writeTemp(
        labels({ [LABEL_KEYS.created]: '2020-01-01T00:00:00Z' }),
        'labels.json'
      ),
      '--revision',
      SHA,
      '--created',
      CREATED,
    ]);
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain('fallo(s)');
  });

  it('marca las etiquetas como skipped cuando no hay --labels-json', () => {
    const { stdout } = runCli([
      '--version-json',
      versionPath(),
      '--revision',
      SHA,
      '--created',
      CREATED,
    ]);
    expect(stdout).toContain('etiquetas OCI');
    expect(stdout).toContain('⏭');
  });

  it('falla de forma cerrada si version.json no existe', () => {
    const { status, stderr } = runCli([
      '--version-json',
      join(tmpdir(), 'no-existe-version.json'),
      '--revision',
      SHA,
      '--created',
      CREATED,
    ]);
    expect(status).toBe(1);
    expect(stderr).toContain('No se pudo leer version.json');
  });

  it('falla de forma cerrada si la imagen no tiene etiquetas (Config.Labels = null)', () => {
    const { status, stderr } = runCli([
      '--version-json',
      versionPath(),
      '--labels-json',
      writeTemp(null, 'labels.json'),
      '--revision',
      SHA,
      '--created',
      CREATED,
    ]);

    expect(status).toBe(1);
    expect(stderr).toContain('no tiene etiquetas OCI');
  });

  it('rechaza argumentos desconocidos', () => {
    const { status, stderr } = runCli(['--nope', 'x']);
    expect(status).toBe(1);
    expect(stderr).toContain('Argumento desconocido');
  });
});
