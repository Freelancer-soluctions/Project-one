## Contexto

Capa negra dinámica sobre la imagen del Stage 3 con Schemathasis, complementaria al lint estático (Spectral) de
`api-contract-linting`. Fail-closed y reproducible.

## Decisiones

### D1 — Consumo del transfer-package (tar → docker load), no digest publicado

- Correr Schemathasis contra el contenedor cargado desde el `transfer-package` (tar → `docker load`), mismo patrón que
  `image-boot-smoke` (ci.yml:3784–3900), con polling al run de Build y presupuesto testado
  (`workflow-polling-budget.test.mjs`). No "digest publicado" (eso es Stage 5). No rebuild.

### D2 — Fail-closed (exit 1 y 2)

- Cualquier exit ≠ 0 falla el job. Evita falsos verdes.

### D3 — `fail-on` warnings explícito

- Listar `missing_auth`, `rate_limited`, `missing_test_data`, `validation_mismatch`.

### D4 — Reproducibilidad con `--seed`

- Pasar `--seed` (o `--generation-deterministic`) para runs idénticos.

### D5 — Evidencia JUnit

- `--report junit` + `upload-artifact if: always()`.

## Migración / Rollback

- Sin cambios de app. Rollback = revertir el commit.
