## Contexto

El job `image-boot-smoke` ya existe en `ci.yml` (línea 3821) y está cableado en `postbuild-tests-complete` (línea 4559).
Este change documenta su contrato y mecánica (activación Opción B, sin polling, sin trigger-divergence).

## Decisiones

### D1 — Activación Opción B (needs: [repo-discovery, build])

- `build` es reusable workflow (build.yml via workflow_call). Sin polling. Sin trigger-divergence.

### D2 — /health 503 aceptado

- El objetivo es el boot del artefacto, no el esquema. DB sin esquema → 503 aceptado.

### D3 — Skip autorizado

- Si no hay cambios server/shared, el job se salta (skip autorizado, tratado como passing por el agregador).

## Migración / Rollback

- Sin cambios de app ni de CI. Rollback = revertir el commit (solo docs).
