## Contexto

Documentación del job `e2e` (desactivado por diseño) y su ruta de activación.

## Decisiones

- El job permanece `if: false` hasta activación explícita.
- `ci-e2e-ephemeral-critical` es dueño del subset crítico (job nuevo).
- Al activar: flip `if: false`, quitar de `DISABLED_JOBS`, aplicar cláusula TIA.

## Migración / Rollback

- Solo specs/docs.
