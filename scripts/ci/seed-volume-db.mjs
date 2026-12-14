#!/usr/bin/env node

// ============================================================================
// seed-volume-db.mjs — seed sintético determinista de volumen
// (change `cd-stage6-migration-volume-verification`)
// ============================================================================
// Genera SQL (no usa el ORM) para poblar una DB de volumen (`volume-test`),
// NUNCA staging/producción. Contrato:
//
//   - `setseed(0.42)` al inicio => misma data en cada corrida.
//   - `generate_series` => millones de filas en segundos.
//   - FK skew: `floor(power(random(), k) * parentCount)` concentra hijos en
//     pocos padres (peor caso de locking), configurable con `--skew`.
//   - NULLs heredados NO uniformes: `random() < 0.15` en columnas nullable.
//   - Idempotencia: aborta si la tabla destino no está vacía, salvo
//     `--truncate` explícito (TRUNCATE + re-seed).
//
// Uso:
//   node scripts/ci/seed-volume-db.mjs --rows 3000000 \
//     --parents '{"userIds":[1],"productIds":[1],"warehouseIds":[1]}' \
//     [--truncate] > seed.sql
// ============================================================================

import { pathToFileURL } from 'node:url';

export const DEFAULT_SEED = 0.42;
export const DEFAULT_ROWS = 1_000_000;
export const DEFAULT_SKEW = 2.5;
/** Fracción de NULLs en columnas nullable (no uniforme por diseño). */
export const NULL_FRACTION = 0.15;

/** `true` si no se dieron padres explícitos (modo auto-detect). */
export function useAutoParents(parents) {
  if (parents === undefined || parents === null) return true;
  if (typeof parents !== 'object') return false;
  return Object.keys(parents).length === 0;
}

/**
 * Valida las listas de padres (IDs existentes). Sin padres no hay FKs válidas.
 *
 * @param {{ userIds?: number[], productIds?: number[], warehouseIds?: number[] }} parents
 */
export function validateParents(parents) {
  const required = ['userIds', 'productIds', 'warehouseIds'];
  for (const key of required) {
    const value = parents?.[key];
    if (!Array.isArray(value) || value.length === 0) {
      throw new Error(`parents.${key} es obligatorio y no puede estar vacío`);
    }
    if (value.some((id) => !Number.isInteger(id) || id <= 0)) {
      throw new Error(`parents.${key} contiene IDs inválidos`);
    }
  }
  return parents;
}

/** Guard fail-closed: solo TRUNCATE con bandera explícita. */
export function buildGuardSql({ table, truncate }) {
  return truncate
    ? `TRUNCATE TABLE "${table}" RESTART IDENTITY;`
    : `DO $$ BEGIN IF EXISTS (SELECT 1 FROM "${table}" LIMIT 1) THEN RAISE EXCEPTION 'tabla ${table} no vacía: usar --truncate'; END IF; END $$;`;
}

function quoteList(values) {
  return values.join(', ');
}

/**
 * Construye el SQL completo. Determinista para los mismos argumentos.
 *
 * @param {{ rows?: number, seed?: number, skew?: number, truncate?: boolean, parents: object }} input
 * @returns {string}
 */
export function buildSeedSql({
  rows = DEFAULT_ROWS,
  seed = DEFAULT_SEED,
  skew = DEFAULT_SKEW,
  truncate = false,
  parents,
}) {
  const auto = useAutoParents(parents);
  if (!auto) validateParents(parents);
  if (!Number.isInteger(rows) || rows <= 0) {
    throw new Error(`rows inválido: ${rows}`);
  }
  if (!(skew > 0)) {
    throw new Error(`skew inválido: ${skew}`);
  }

  // Modo explícito: arrays literales. Modo auto: los IDs salen de las tablas
  // padre existentes (LIMIT 50), así el seed no depende de variables a mano.
  const pick = (values, column) =>
    auto
      ? `p.${column}[1 + floor(power(random(), ${skew}) * array_length(p.${column}, 1))::int]`
      : `(ARRAY[${quoteList(values)}])[1 + floor(power(random(), ${skew}) * ${values.length})::int]`;
  const pickUser = (values, column) => pick(values, column);
  const productIds = parents?.productIds;
  const warehouseIds = parents?.warehouseIds;
  const userIds = parents?.userIds;

  const prelude = auto
    ? [
        '-- Modo auto: padres tomados de las tablas existentes (máx. 50 por tabla).',
        'DO $$ DECLARE u int; pr int; w int; BEGIN',
        '  SELECT count(*) INTO u FROM "users";',
        '  SELECT count(*) INTO pr FROM products;',
        '  SELECT count(*) INTO w FROM warehouse;',
        '  IF u = 0 OR pr = 0 OR w = 0 THEN',
        "    RAISE EXCEPTION 'seed de volumen sin datos padre: users=%, products=%, warehouse=% — carga datos base o pasa --parents', u, pr, w;",
        '  END IF;',
        'END $$;',
        'WITH parents AS (',
        '  SELECT',
        '    ARRAY(SELECT id FROM "users" ORDER BY id LIMIT 50) AS user_ids,',
        '    ARRAY(SELECT id FROM products ORDER BY id LIMIT 50) AS product_ids,',
        '    ARRAY(SELECT id FROM warehouse ORDER BY id LIMIT 50) AS warehouse_ids',
        ')',
      ]
    : [];
  const fromClause = auto
    ? `FROM generate_series(1, ${rows}) AS g CROSS JOIN parents p;`
    : `FROM generate_series(1, ${rows}) AS g;`;

  return [
    '-- Seed sintético de volumen (determinista). NUNCA ejecutar en staging/prod.',
    `SELECT setseed(${seed});`,
    buildGuardSql({ table: 'inventoryMovement', truncate }),
    ...prelude,
    `INSERT INTO "inventoryMovement" (
       "productId", "warehouseId", "quantity", "type", "reason",
       "createdOn", "createdBy", "updatedOn", "updatedBy"
     )
     SELECT
       ${pickUser(productIds, 'product_ids')},
       ${pickUser(warehouseIds, 'warehouse_ids')},
       (random() * 100)::int - 50,
       (ARRAY['ENTRY','EXIT','TRANSFERENCE','ADJUSTMENT'])[1 + floor(random() * 4)::int]::"movementType",
       CASE WHEN random() < ${NULL_FRACTION} THEN NULL ELSE 'seed-' || g END,
       timestamp '2024-01-01' + (g * interval '1 second'),
       ${pickUser(userIds, 'user_ids')},
       CASE WHEN random() < ${NULL_FRACTION} THEN NULL ELSE timestamp '2024-06-01' + (g * interval '1 second') END,
       CASE WHEN random() < ${NULL_FRACTION} THEN NULL ELSE ${pickUser(userIds, 'user_ids')} END
     ${fromClause}`,
    '',
    `-- ${rows} filas objetivo; FK skew k=${skew}; NULL fraction=${NULL_FRACTION}; seed=${seed}; parents=${auto ? 'auto' : 'explicit'}`,
  ].join('\n');
}

/** CLI: imprime el SQL en stdout (el workflow lo ejecuta con psql). */
function main() {
  const args = process.argv.slice(2);
  const get = (name, fallback) => {
    const index = args.indexOf(name);
    return index >= 0 ? args[index + 1] : fallback;
  };
  try {
    const rawParents = get('--parents', undefined);
    const parents =
      rawParents === undefined ? undefined : JSON.parse(rawParents);
    const sql = buildSeedSql({
      rows: Number(get('--rows', DEFAULT_ROWS)),
      seed: Number(get('--seed', DEFAULT_SEED)),
      skew: Number(get('--skew', DEFAULT_SKEW)),
      truncate: args.includes('--truncate'),
      parents,
    });
    process.stdout.write(sql);
  } catch (error) {
    console.error(`::error::seed-volume-db: ${error.message}`);
    process.exit(1);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
