import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs, validateRegistry } from './feature-flag-registry.mjs';

const NOW = new Date('2026-12-11T00:00:00.000Z');

function registry(flags) {
  return { flags };
}

function flag(overrides = {}) {
  return {
    name: 'FEATURE_SAMPLE',
    type: 'release',
    owner: '@platform',
    description: 'Flag de ejemplo',
    createdAt: '2026-12-01',
    expiresAt: null,
    ...overrides,
  };
}

function validate(flags, options = {}) {
  return validateRegistry(registry(flags), { now: NOW, ...options });
}

describe('feature-flag-registry (unit)', () => {
  it('el registro versionado del repo es válido', () => {
    const versioned = JSON.parse(
      readFileSync(path.resolve('config/feature-flags.registry.json'), 'utf8')
    );

    const verdict = validateRegistry(versioned, { now: NOW });

    expect(verdict.errors).toEqual([]);
  });

  it('acepta un flag bien formado y nace OFF por contrato', () => {
    const verdict = validate([flag()]);

    expect(verdict.errors).toEqual([]);
    expect(verdict.warnings).toEqual([]);
  });

  it('rechaza nombres fuera de FEATURE_<NAME> y duplicados', () => {
    const verdict = validate([
      flag({ name: 'feature_lower' }),
      flag({ name: 'FEATURE_OK' }),
      flag({ name: 'FEATURE_OK' }),
    ]);

    expect(verdict.errors).toHaveLength(2);
    expect(verdict.errors[0]).toContain('FEATURE_<NAME>');
    expect(verdict.errors[1]).toContain('duplicado');
  });

  it('rechaza tipo, owner y description inválidos', () => {
    const verdict = validate([
      flag({ type: 'toggle', owner: '  ', description: '' }),
      flag({ name: 'FEATURE_TWO', type: 'ops' }),
    ]);

    expect(verdict.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining(
          '`type` debe ser release|experiment|ops|permission'
        ),
        expect.stringContaining('`owner` es obligatorio'),
        expect.stringContaining('`description` es obligatoria'),
      ])
    );
  });

  it('rechaza fechas inválidas, futuras o incoherentes', () => {
    const verdict = validate([
      flag({ name: 'FEATURE_BAD_DATE', createdAt: '2026-13-01' }),
      flag({ name: 'FEATURE_FUTURE', createdAt: '2027-01-01' }),
      flag({
        name: 'FEATURE_BEFORE',
        createdAt: '2026-12-01',
        expiresAt: '2026-11-01',
      }),
      flag({
        name: 'FEATURE_BAD_EXPIRES',
        createdAt: '2026-12-01',
        expiresAt: 'pronto',
      }),
    ]);

    expect(verdict.errors).toHaveLength(4);
    expect(verdict.errors[0]).toContain('`createdAt` debe ser una fecha ISO');
    expect(verdict.errors[1]).toContain('está en el futuro');
    expect(verdict.errors[2]).toContain('anterior a `createdAt`');
    expect(verdict.errors[3]).toContain('`expiresAt` debe ser null');
  });

  it('avisa a partir de 30 días y falla a partir de 60 (release/experiment)', () => {
    const verdict = validate([
      flag({ name: 'FEATURE_MONTH', createdAt: '2026-11-05' }),
      flag({ name: 'FEATURE_TWO_MONTHS', createdAt: '2026-10-01' }),
      flag({ name: 'FEATURE_EDGE', createdAt: '2026-10-11' }),
    ]);

    expect(verdict.warnings).toEqual([
      expect.stringContaining('FEATURE_MONTH lleva 36 días'),
    ]);
    expect(verdict.errors).toEqual([
      expect.stringContaining('FEATURE_TWO_MONTHS lleva 71 días'),
      expect.stringContaining('FEATURE_EDGE lleva 61 días'),
    ]);
  });

  it('ops/permission son permanentes y no expiran', () => {
    const verdict = validate([
      flag({
        name: 'FEATURE_KILL_SWITCH',
        type: 'ops',
        createdAt: '2025-01-01',
      }),
      flag({
        name: 'FEATURE_ADMIN_ONLY',
        type: 'permission',
        createdAt: '2025-01-01',
      }),
    ]);

    expect(verdict.errors).toEqual([]);
    expect(verdict.warnings).toEqual([]);
  });

  it('respeta umbrales configurables', () => {
    const verdict = validate([flag({ createdAt: '2026-12-01' })], {
      warnDays: 5,
      failDays: 20,
    });

    expect(verdict.warnings).toEqual([
      expect.stringContaining('lleva 10 días'),
    ]);
    expect(verdict.errors).toEqual([]);
  });

  it('falla cerrado ante un registro mal formado', () => {
    expect(validateRegistry(null, { now: NOW }).errors).toHaveLength(1);
    expect(validateRegistry({ flags: 'nope' }, { now: NOW }).errors).toEqual([
      '`flags` debe ser un array',
    ]);
    expect(validateRegistry({ flags: ['nope'] }, { now: NOW }).errors).toEqual([
      'flags[0]: cada flag debe ser un objeto',
    ]);
  });
});

describe('feature-flag-registry CLI (unit)', () => {
  it('parsea los flags soportados', () => {
    const options = parseArgs([
      '--file',
      'custom.json',
      '--now',
      '2026-12-11',
      '--warn-days',
      '7',
      '--fail-days',
      '14',
    ]);

    expect(options).toMatchObject({
      file: 'custom.json',
      warnDays: 7,
      failDays: 14,
    });
    expect(options.now.toISOString()).toBe('2026-12-11T00:00:00.000Z');
  });

  it('rechaza argumentos inválidos', () => {
    expect(() => parseArgs(['--file'])).toThrow('--file requiere un valor');
    expect(() => parseArgs(['--now', 'ayer'])).toThrow(
      '--now requiere una fecha válida'
    );
    expect(() => parseArgs(['--warn-days', 'x'])).toThrow(
      '--warn-days requiere un entero'
    );
    expect(() => parseArgs(['--fail-days', 'x'])).toThrow(
      '--fail-days requiere un entero'
    );
    expect(() => parseArgs(['--unknown'])).toThrow('argumento desconocido');
    expect(() => parseArgs(['--warn-days', '30', '--fail-days', '7'])).toThrow(
      '--fail-days no puede ser menor que --warn-days'
    );
  });
});
