## Contexto

El job `image-boot-smoke` ya existe en `ci.yml` y está cableado en `postbuild-tests-complete`.
Este change documenta su contrato y mecánica (activación Opción B, sin polling, sin trigger-divergence).

## ADR / RFC

- ADR: Activación Opción B (`needs: [repo-discovery, build]`) frente a polling (`workflow_run`/`gh run download`) y trigger-divergence. Referencia: docs de GitHub Actions ("Never make a job wait on another job by polling — use workflow_run or needs"), rob-knight.com (GitHub Actions OSS reference). Decisión: sin polling, sin trigger-divergence. Threat model: N/A (documentación CI, sin auth ni datos).

## Decisiones

### D1 — Activación Opción B (needs: [repo-discovery, build])

- `build` es reusable workflow (build.yml via workflow_call). Sin polling. Sin trigger-divergence.

### D2 — /health 503 aceptado

- El objetivo es el boot del artefacto, no el esquema. DB sin esquema → 503 aceptado.

### D3 — Skip autorizado

- Si no hay cambios server/shared, el job se salta (skip autorizado, tratado como passing por el agregador).

## Migración / Rollback

- Sin cambios de app ni de CI. Rollback = revertir el commit (solo docs).
