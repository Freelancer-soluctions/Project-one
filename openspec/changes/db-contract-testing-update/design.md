## Contexto

Actualización para cubrir la caja de migraciones del Stage 4 y añadir coverage de integración.

## Decisiones

- El job `db-contract` (prebuild) se mantiene; la caja Stage 4 se documenta/fija aquí.
- Cobertura de integración se recolecta (sin umbral absoluto propio, Fowler) y se entrega como lcov a Sonar.

## Migración / Rollback

- Solo specs/docs.
