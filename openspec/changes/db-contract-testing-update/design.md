## Contexto

Actualización para cubrir la caja de migraciones del Stage 4 y añadir coverage de integración.

## Decisiones

- El job `db-contract` (prebuild) se mantiene; la caja Stage 4 se documenta/fija aquí.
- Coverage de integración se aplica vía `check-coverage.mjs --type integration`.

## Migración / Rollback

- Solo specs/docs.
