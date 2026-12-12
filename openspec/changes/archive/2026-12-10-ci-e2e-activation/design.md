## Contexto

Documentación del job `e2e` (desactivado por diseño) y su ruta de activación.

## Decisiones

- El job permanece `if: false` hasta activación explícita.
- `ci-e2e-ephemeral-critical` es dueño del subset crítico (job nuevo).
- Al activar: flip `if: false`, quitar de `DISABLED_JOBS`, aplicar cláusula TIA.

## Threat model (N/A — documentación CI)

- Job desactivado por diseño (`if: false`); no corre código en PRs.
- Al activar: aplicar cláusula TIA (diff-scoped + guard D7); sin `continue-on-error` (blocking).
- Sin secretos del repo en el job; permisos mínimos (`contents: read`).

## Migración / Rollback

- Solo specs/docs.
