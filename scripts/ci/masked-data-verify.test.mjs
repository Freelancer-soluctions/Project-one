import { describe, expect, it } from 'vitest';
import {
  buildMaskedDataReport,
  detectPiiInValue,
  maskValue,
  normalizeRows,
  PII_PATTERNS,
  scanRows,
} from './masked-data-verify.mjs';

describe('detectPiiInValue', () => {
  it('detecta email, teléfono, RFC y CURP', () => {
    expect(detectPiiInValue('ana@example.com')).toContain('email');
    expect(detectPiiInValue('5512345678')).toContain('phone');
    expect(detectPiiInValue('ABCD010101XYZ')).toContain('rfc');
    expect(detectPiiInValue('ABCD010101HDFXYZ01')).toContain('curp');
  });

  it('no marca valores sintéticos normales', () => {
    expect(detectPiiInValue('seed-123')).toEqual([]);
    expect(detectPiiInValue(42)).toEqual([]);
    expect(detectPiiInValue(null)).toEqual([]);
    expect(detectPiiInValue(undefined)).toEqual([]);
  });

  it('los patrones son independientes y documentados', () => {
    expect(Object.keys(PII_PATTERNS).sort()).toEqual([
      'curp',
      'email',
      'phone',
      'rfc',
    ]);
  });
});

describe('maskValue', () => {
  it('deja solo 2 caracteres visibles', () => {
    expect(maskValue('ana@example.com')).toBe(`an${'*'.repeat(13)}`);
    expect(maskValue('')).toBe('');
  });
});

describe('scanRows', () => {
  it('cuenta celdas e ignora null/undefined', () => {
    expect(
      scanRows([
        { name: 'seed-1', note: null },
        { name: 'seed-2', email: 'a@b.co' },
      ])
    ).toEqual({
      checked: 3,
      findings: [{ rule: 'email', column: 'email', sample: 'a@****' }],
    });
  });

  it('tolera filas vacías', () => {
    expect(scanRows([])).toEqual({ checked: 0, findings: [] });
    expect(scanRows([null])).toEqual({ checked: 0, findings: [] });
  });
});

describe('normalizeRows', () => {
  it('trata como vacío la salida de psql sin filas', () => {
    // `json_agg` sobre cero filas devuelve NULL y `psql -tAc` imprime vacío.
    expect(normalizeRows('')).toEqual([]);
    expect(normalizeRows('\n')).toEqual([]);
    expect(normalizeRows('null')).toEqual([]);
    expect(normalizeRows(undefined)).toEqual([]);
  });

  it('acepta un array y rechaza un objeto', () => {
    expect(normalizeRows('[{"a":1}]')).toEqual([{ a: 1 }]);
    expect(() => normalizeRows('{"a":1}')).toThrow('array de filas');
  });
});

describe('buildMaskedDataReport', () => {
  it('pasa sin hallazgos y falla con ellos (fail-closed)', () => {
    expect(buildMaskedDataReport({ checked: 10, findings: [] })).toMatchObject({
      passed: true,
      source: 'unknown',
    });
    const report = buildMaskedDataReport({
      checked: 1,
      findings: [{ rule: 'phone', column: 'tel', sample: '55********' }],
      source: 'dump.json',
    });
    expect(report.passed).toBe(false);
    expect(report.source).toBe('dump.json');
  });
});
