import { describe, expect, it } from 'vitest';
import {
  countPendingMigrations,
  isMigrationsApplied,
  READY_TIMEOUT_MS,
} from './migrations.js';

describe('countPendingMigrations (unit)', () => {
  it('devuelve 0 sin filas', async () => {
    expect(await countPendingMigrations(async () => [])).toBe(0);
  });

  it('convierte bigint/string a number', async () => {
    expect(await countPendingMigrations(async () => [{ pending: 2n }])).toBe(2);
    expect(await countPendingMigrations(async () => [{ pending: '3' }])).toBe(
      3
    );
  });

  it('propaga errores de la query (tabla ausente / DB caída)', async () => {
    await expect(
      countPendingMigrations(async () => {
        throw new Error('relation "_prisma_migrations" does not exist');
      })
    ).rejects.toThrow('does not exist');
  });

  it('rechaza conteos inválidos', async () => {
    await expect(
      countPendingMigrations(async () => [{ pending: 'abc' }])
    ).rejects.toThrow('inválido');
    await expect(
      countPendingMigrations(async () => [{ pending: -1 }])
    ).rejects.toThrow('inválido');
  });

  it('rechaza al superar el timeout', async () => {
    await expect(
      countPendingMigrations(() => new Promise(() => {}), 5)
    ).rejects.toThrow('timeout');
  });

  it('expone el timeout por defecto del readiness (1 s)', () => {
    expect(READY_TIMEOUT_MS).toBe(1000);
  });
});

describe('isMigrationsApplied (unit)', () => {
  it('true solo con cero pendientes', async () => {
    expect(await isMigrationsApplied(async () => [{ pending: 0 }])).toBe(true);
    expect(await isMigrationsApplied(async () => [])).toBe(true);
  });

  it('false con migraciones pendientes', async () => {
    expect(await isMigrationsApplied(async () => [{ pending: 1 }])).toBe(false);
  });

  it('false si la query falla (fail-closed)', async () => {
    await expect(
      isMigrationsApplied(async () => {
        throw new Error('DB down');
      })
    ).rejects.toThrow('DB down');
  });
});
