# Stage 6 — Datos de volumen: decisión sintético vs copia enmascarada

> Change: `openspec/changes/cd-stage6-masked-data-copy/`.
> Delta spec: `specs/data-masking-pipeline/spec.md`.

## Decisión (single source of truth)

**Stage 6 usa únicamente datos sintéticos.** No hay copia de producción, ni
enmascarada ni cruda. C10 (`cd-stage6-migration-volume-verification`) consume
esta decisión; un cambio de decisión exige actualizar este documento primero.

## Criterios evaluados

| Criterio                    | Sintético (elegido)                    | Copia enmascarada                                                                          |
| --------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------ |
| PII                         | ninguna por diseño                     | requiere inventario + revisión PIA                                                         |
| Refresco                    | determinista (`setseed`), sin cadencia | job semanal + lock + almacenamiento                                                        |
| Coste                       | 0 (se genera en segundos)              | S3/KMS + RDS temporal + cómputo                                                            |
| RDS `postgresql_anonymizer` | no aplica                              | no está en la lista de extensiones de RDS → pipeline externo (dump → contenedor → restore) |
| Realismo                    | modela NULLs no uniformes y skew de FK | real, pero sesga el volumen histórico                                                      |
| Riesgo de fuga              | nulo                                   | alto si el gate falla en silencio                                                          |

## Qué hace el pipeline

1. `scripts/ci/seed-volume-db.mjs` genera SQL determinista (`setseed(0.42)`,
   `generate_series`, FK skew, NULLs no uniformes, TRUNCATE guard).
2. `scripts/ci/migration-volume-verify.mjs` mide `migrate deploy`, captura lock
   waits, schema diff, `migrate status` y una suite representativa; escribe
   `migration-volume-report.json`.
3. `scripts/ci/masked-data-verify.mjs` escanea la muestra usada por CI y falla
   (exit 1) si encuentra forma de PII (email, teléfono de 10 dígitos, RFC,
   CURP). El reporte nunca contiene el valor completo (solo 2 caracteres).
   Una muestra vacía (`psql` sin filas o `json_agg` = `null`) equivale a cero
   filas revisadas, no a un error: el gate pasa con `checked: 0`.
   **Alcance de la muestra:** `migration-volume.yml` toma solo `productId`,
   `warehouseId` y `reason` de `inventoryMovement` (las columnas que crea el seed
   sintético). Un valor con forma de PII en otra tabla o columna (p. ej. `users`)
   no lo ve este gate: para cubrirlo hay que ampliar la query del step.

## "Quién genera y refresca"

Nadie refresca datos de producción: el **synthetic seed se regenera** en cada
corrida del workflow `migration-volume.yml` (schedule semanal + dispatch
manual). No hay cadencia de copia, lock de refresco ni snapshot que rotar.

## Phase 2 (condicional, archivada como no-op)

La fase 2 del change (PostgreSQL Anonymizer, Replica Masking, S3 SSE-KMS,
revisión PIA) **no se implementa** mientras esta decisión siga vigente. Si se
reabre:

1. Revisión PII/PIA (gate Phase 0) antes de escribir código.
2. Verificar si RDS expone `postgresql_anonymizer`; si no, pipeline externo con
   imagen pineada por digest + Trivy.
3. Reglas por columna/rol, cadencia semanal, advisory lock, rollback al último
   snapshot enmascarado o al seed sintético.
4. Wiring de `masked-data-verify` al agregador `stage6-testing-complete` como
   required check.

## Verificación

```bash
npx vitest run --config config/vitest/vitest.scripts.config.js \
  scripts/ci/masked-data-verify.test.mjs scripts/ci/seed-volume-db.test.mjs
npx openspec validate cd-stage6-masked-data-copy --strict
```

Pendiente (externo): la revisión PIA firmada y el acceso a RDS real.
