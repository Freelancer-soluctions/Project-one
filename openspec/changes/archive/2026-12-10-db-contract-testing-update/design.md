## Contexto

Actualización para cubrir la caja de migraciones del Stage 4 y añadir coverage de integración.

## Decisiones

- El job `db-contract` (prebuild) se mantiene; la caja Stage 4 se documenta/fija aquí.
- Cobertura de integración se recolecta (sin umbral absoluto propio, Fowler) y se entrega como lcov a Sonar.

## Threat model (N/A — tooling CI)

- Sin auth ni datos sensibles; solo tooling de testing y cobertura.
- El artefacto `coverage-integration-server` es aditivo y no afecta producción.

## Migración / Rollback

- Alcance real: scripts (package.json), config (vitest.config.ts), ci.yml (job test-integration). Rollback = revert de commits. El artefacto `coverage-integration-server` es aditivo y no afecta producción.
