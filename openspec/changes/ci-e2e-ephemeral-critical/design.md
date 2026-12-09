## Contexto

Subset crítico de E2E (happy paths) sobre entorno efímero en Stage 4, complementario a `ci-e2e` (job completo, `if: false`)
y a la regresión completa del Stage 7 (Fowler: E2E como "segunda línea de defensa").

## Decisiones

### D1 — Subset crítico, no suite completa

- Solo happy paths críticos en el PR; regresión completa → Stage 7.

### D2 — trace on-first-retry + artifact

- `trace: 'on-first-retry'` y upload de traces en fallo para debugging.

### D3 — Entorno efímero (resuelto: docker-compose + docker load del transfer-package)

- Preview/ephemeral deploy vía docker-compose/servicios + `docker load` del transfer-package (patrón image-boot-smoke,
  ci.yml:3784–3900); destroy al finalizar. Vercel/Qovery descartados (contexto AWS ECS Fargate).

### D4 — No activar ci-e2e completo

- El job completo sigue `if: false`; este change solo añade el subset.

## Migración / Rollback

- Sin cambios de app. Rollback = revertir el commit.
