## Why

La caja "Migraciones: DB vacía (migrate deploy + prisma diff --exit-code) + suite post-migrate" de §23.3 no tiene change que la cubra. La implementación parcial existe (`test-integration` hace `prisma migrate deploy` + suite; `db-contract` hace `prisma migrate diff --exit-code`), pero este último es job prebuild, no Stage 4, y la caja completa no está documentada/fijada.

## What Changes

- Documentar la caja completa de migraciones en un change dedicado.
- Extender `check-coverage.mjs --type integration` al suite `test-integration` (coverage de integración, G9).
- Añadir el job de migraciones a `postbuild-tests-complete.needs`.

## Capabilities

### Modified Capabilities

- `db-contract-testing`: ampliar cobertura de migraciones Stage 4.

## Impact

- Specs/docs; alineación con §23.3.
- No afecta producción.
