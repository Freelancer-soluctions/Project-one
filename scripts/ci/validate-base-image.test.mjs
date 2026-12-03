// scripts/ci/validate-base-image.test.mjs
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  parseFirstFrom,
  splitImageReference,
  validateAllowlist,
  validateBaseImage,
} from './validate-base-image.mjs';

const SCRIPT = resolve('scripts/ci/validate-base-image.mjs');
const DIGEST = `sha256:${'a'.repeat(64)}`;
const OTHER_DIGEST = `sha256:${'b'.repeat(64)}`;

const DOCKERFILE = `# syntax=docker/dockerfile:1
# FROM node:18-alpine@${DIGEST} (comentario, no cuenta)
ARG NODE_VERSION=22

FROM node:22-alpine@${DIGEST} AS base
WORKDIR /app

FROM base AS deps
RUN echo hola
`;

const allowlist = (images) => ({ images });

const approvedEntry = (overrides = {}) => ({
  image: 'node:22-alpine',
  digest: DIGEST,
  owner: '@Freelancer-soluctions/devops-team',
  approved: '2026-12-01',
  ...overrides,
});

describe('parseFirstFrom', () => {
  it('devuelve la primera FROM ignorando comentarios y líneas en blanco', () => {
    expect(parseFirstFrom(DOCKERFILE)).toEqual({
      reference: `node:22-alpine@${DIGEST}`,
      stage: 'base',
      line: 5,
    });
  });

  it('soporta --platform y FROM sin AS', () => {
    expect(
      parseFirstFrom(`FROM --platform=linux/amd64 node:22-alpine@${DIGEST}`)
    ).toEqual({
      reference: `node:22-alpine@${DIGEST}`,
      stage: null,
      line: 1,
    });
  });

  it('devuelve null si no hay FROM', () => {
    expect(parseFirstFrom('# solo comentarios\nARG X=1\n')).toBeNull();
  });
});

describe('splitImageReference', () => {
  it('separa imagen y digest', () => {
    expect(splitImageReference(`node:22-alpine@${DIGEST}`)).toEqual({
      image: 'node:22-alpine',
      digest: DIGEST,
    });
  });

  it('devuelve digest null cuando la referencia no está fijada por digest', () => {
    expect(splitImageReference('node:22-alpine')).toEqual({
      image: 'node:22-alpine',
      digest: null,
    });
  });
});

describe('validateAllowlist', () => {
  it('acepta una lista bien formada', () => {
    const result = validateAllowlist(allowlist([approvedEntry()]));
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.images).toEqual([
      { image: 'node:22-alpine', digest: DIGEST },
    ]);
  });

  it('falla si la forma no es { images: [] }', () => {
    expect(validateAllowlist(undefined).valid).toBe(false);
    expect(validateAllowlist({}).valid).toBe(false);
    expect(validateAllowlist({ images: 'node:22-alpine' }).valid).toBe(false);
  });

  it('falla si la lista está vacía', () => {
    const result = validateAllowlist(allowlist([]));
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toContain('vacía');
  });

  it('exige image, digest, owner y approved en cada entrada', () => {
    const result = validateAllowlist(
      allowlist([{ image: '', digest: '', approved: '' }])
    );
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('falta `image`'),
        expect.stringContaining('falta `digest`'),
        expect.stringContaining('falta `owner`'),
        expect.stringContaining('falta `approved`'),
      ])
    );
  });

  it('exige digest sha256:<64 hex> y fecha YYYY-MM-DD', () => {
    const result = validateAllowlist(
      allowlist([
        approvedEntry({ digest: 'sha256:short', approved: '01/12/2026' }),
      ])
    );
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toContain('sha256:<64 hex>');
    expect(result.errors.join(' ')).toContain('YYYY-MM-DD');
  });
});

describe('validateBaseImage', () => {
  it('acepta la base actual aprobada', () => {
    const result = validateBaseImage(DOCKERFILE, allowlist([approvedEntry()]));
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.baseImage).toEqual({
      image: 'node:22-alpine',
      digest: DIGEST,
    });
  });

  it('falla si la imagen base no está en la lista', () => {
    const dockerfile = `FROM nginx:alpine@${DIGEST} AS base\n`;
    const result = validateBaseImage(dockerfile, allowlist([approvedEntry()]));
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toContain(
      '"nginx:alpine" no está en la lista aprobada'
    );
    expect(result.errors.join(' ')).toContain(
      '.github/approved-base-images.json'
    );
  });

  it('falla si el digest cambió sin actualizar la lista', () => {
    const dockerfile = `FROM node:22-alpine@${OTHER_DIGEST} AS base\n`;
    const result = validateBaseImage(dockerfile, allowlist([approvedEntry()]));
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toContain(
      'no coincide con la lista aprobada'
    );
    expect(result.errors.join(' ')).toContain('config-baseline.json');
  });

  it('falla si la base no está fijada por digest', () => {
    const result = validateBaseImage(
      'FROM node:22-alpine AS base\n',
      allowlist([approvedEntry()])
    );
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toContain('no está fijada por digest');
  });

  it('falla si el Dockerfile no tiene FROM', () => {
    const result = validateBaseImage('ARG X=1\n', allowlist([approvedEntry()]));
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toContain('ninguna instrucción FROM');
  });

  it('falla si la lista es inválida aunque la base coincida', () => {
    const result = validateBaseImage(
      DOCKERFILE,
      allowlist([approvedEntry({ owner: '' })])
    );
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toContain('falta `owner`');
  });

  it('acepta la base cuando hay varias entradas aprobadas', () => {
    const other = approvedEntry({
      image: 'node:20-alpine',
      digest: OTHER_DIGEST,
    });
    const result = validateBaseImage(
      DOCKERFILE,
      allowlist([other, approvedEntry()])
    );
    expect(result.valid).toBe(true);
  });
});

describe('CLI (fail-closed)', () => {
  const run = (args) =>
    execFileSync(process.execPath, [SCRIPT, ...args], {
      encoding: 'utf8',
      stdio: 'pipe',
    });

  const withTempFiles = (files, callback) => {
    const dir = mkdtempSync(join(tmpdir(), 'base-image-'));
    try {
      const paths = {};
      for (const [name, content] of Object.entries(files)) {
        paths[name] = join(dir, name);
        writeFileSync(paths[name], content);
      }
      return callback(paths, dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it('exit 0 con la base aprobada', () => {
    withTempFiles(
      {
        Dockerfile: DOCKERFILE,
        'approved.json': JSON.stringify(allowlist([approvedEntry()])),
      },
      (paths) => {
        const out = run([paths.Dockerfile, paths['approved.json']]);
        expect(out).toContain('allowlist OK');
      }
    );
  });

  it('exit 1 con la base no aprobada', () => {
    withTempFiles(
      {
        Dockerfile: `FROM nginx:alpine@${DIGEST} AS base\n`,
        'approved.json': JSON.stringify(allowlist([approvedEntry()])),
      },
      (paths) => {
        expect(() => run([paths.Dockerfile, paths['approved.json']])).toThrow();
      }
    );
  });

  it('exit 1 si la lista no existe', () => {
    withTempFiles({ Dockerfile: DOCKERFILE }, (paths, dir) => {
      expect(() =>
        run([paths.Dockerfile, join(dir, 'missing.json')])
      ).toThrow();
    });
  });

  it('exit 1 si la lista no es JSON válido', () => {
    withTempFiles(
      { Dockerfile: DOCKERFILE, 'approved.json': '{ no-json' },
      (paths) => {
        expect(() => run([paths.Dockerfile, paths['approved.json']])).toThrow();
      }
    );
  });

  it('usa el Dockerfile y la lista reales del repo', () => {
    const out = execFileSync(process.execPath, [SCRIPT], {
      encoding: 'utf8',
      stdio: 'pipe',
    });
    expect(out).toContain('node:22-alpine');
  });
});
