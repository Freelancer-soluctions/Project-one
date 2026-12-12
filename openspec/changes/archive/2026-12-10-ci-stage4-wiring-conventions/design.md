## Contexto

Convenciones transversales de Stage 4 (POST-BUILD INTEGRATE) centralizadas para que los 7 changes las referencien en
lugar de reimplementarlas. Identificadas por el reviewer como enmiendas sistémicas repetidas en 6 de 7 changes.

## Decisiones

### D1 — Centralizar, no duplicar

- Las 4 convenciones (agregador, transfer-package, evidencia, flaky) se documentan aquí y se referencian desde los 7 changes.

### D2 — No modificar scripts ni agregador

- Este change solo documenta la convención de uso. Los scripts (`stage-aggregator-verdict.mjs`, `workflow-polling-budget.test.mjs`)
  y el agregador (`postbuild-tests-complete`) no se modifican.

### D3 — Convención de evidencia apunta a ci-test-evidence

- La convención de evidencia se define en `ci-test-evidence` y se referencia aquí.

## Threat model (N/A — documentación CI)

- Sin impacto de seguridad: no modifica CI ni scripts, solo documenta convenciones.
- No introduce superficie de ataque ni cambia permisos.

## Migración / Rollback

- Sin cambios de código ni CI. Rollback = revertir el commit (solo docs).
