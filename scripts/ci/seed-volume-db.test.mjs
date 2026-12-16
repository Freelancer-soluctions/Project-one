import { describe, expect, it } from 'vitest';
import {
  buildGuardSql,
  buildSeedSql,
  DEFAULT_SEED,
  NULL_FRACTION,
  useAutoParents,
  validateParents,
} from './seed-volume-db.mjs';

const PARENTS = { userIds: [1, 2], productIds: [10], warehouseIds: [20, 21] };

describe('validateParents', () => {
  it('acepta listas válidas', () => {
    expect(validateParents(PARENTS)).toBe(PARENTS);
  });

  it('falla sin padres o con IDs inválidos', () => {
    expect(() => validateParents({})).toThrow('userIds');
    expect(() => validateParents({ ...PARENTS, productIds: [0] })).toThrow(
      'productIds'
    );
    expect(() => validateParents({ ...PARENTS, warehouseIds: ['x'] })).toThrow(
      'warehouseIds'
    );
  });
});

describe('buildGuardSql', () => {
  it('exige --truncate si la tabla no está vacía', () => {
    expect(buildGuardSql({ table: 't', truncate: false })).toContain(
      'RAISE EXCEPTION'
    );
    expect(buildGuardSql({ table: 't', truncate: true })).toBe(
      'TRUNCATE TABLE "t" RESTART IDENTITY;'
    );
  });
});

describe('buildSeedSql', () => {
  it('es determinista y fija setseed', () => {
    const a = buildSeedSql({ rows: 10, parents: PARENTS });
    const b = buildSeedSql({ rows: 10, parents: PARENTS });
    expect(a).toBe(b);
    expect(a).toContain(`SELECT setseed(${DEFAULT_SEED});`);
  });

  it('usa generate_series con el número de filas pedido', () => {
    const sql = buildSeedSql({ rows: 1234, parents: PARENTS });
    expect(sql).toContain('generate_series(1, 1234)');
    expect(sql).toContain('"inventoryMovement"');
  });

  it('aplica skew de FK y NULLs no uniformes', () => {
    const sql = buildSeedSql({ rows: 5, skew: 3, parents: PARENTS });
    expect(sql).toContain('power(random(), 3)');
    expect(sql).toContain(`random() < ${NULL_FRACTION}`);
  });

  it('rechaza filas y skew inválidos', () => {
    expect(() => buildSeedSql({ rows: 0, parents: PARENTS })).toThrow('rows');
    expect(() => buildSeedSql({ rows: 1, skew: 0, parents: PARENTS })).toThrow(
      'skew'
    );
  });

  it('en modo auto toma los padres de la DB y falla claro si no hay', () => {
    const sql = buildSeedSql({ rows: 5 });
    expect(sql).toContain('WITH parents AS');
    expect(sql).toContain('CROSS JOIN parents p');
    expect(sql).toContain('p.product_ids[1 + floor(power(random()');
    // Mensaje accionable antes de que Postgres reporte una FK violada.
    expect(sql).toContain('RAISE EXCEPTION');
    expect(sql).toContain('seed de volumen sin datos padre');
    expect(sql).toContain('parents=auto');
  });

  it('modo auto es determinista y respeta --truncate', () => {
    const a = buildSeedSql({ rows: 3, truncate: true });
    expect(a).toBe(buildSeedSql({ rows: 3, truncate: true }));
    expect(a).toContain('TRUNCATE TABLE "inventoryMovement" RESTART IDENTITY;');
  });
});

describe('useAutoParents', () => {
  it('solo activa el modo auto sin padres explícitos', () => {
    expect(useAutoParents(undefined)).toBe(true);
    expect(useAutoParents(null)).toBe(true);
    expect(useAutoParents({})).toBe(true);
    expect(useAutoParents(PARENTS)).toBe(false);
    expect(useAutoParents({ userIds: [] })).toBe(false);
  });
});
