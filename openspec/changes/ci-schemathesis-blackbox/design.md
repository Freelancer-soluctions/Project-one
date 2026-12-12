## Contexto

Capa negra dinámica sobre la imagen del Stage 3 con Schemathasis, complementaria al lint estático (Spectral) de
`api-contract-linting`. Fail-closed y reproducible.

## Decisiones

### D1 — Consumo del transfer-package (tar → docker load), no digest publicado

- Correr Schemathasis contra el contenedor cargado desde el `transfer-package` (tar → `docker load`), mismo patrón que
  `image-boot-smoke` (ci.yml, Stage 4), sin polling (Opción B: descarga `transfer-package` del mismo run).
  No "digest publicado" (eso es Stage 5). No rebuild.

### D2 — Fail-closed (exit 1 y 2)

- Cualquier exit ≠ 0 falla el job. Evita falsos verdes.

### D3 — `fail-on` warnings explícito

- Listar `missing_auth`, `rate_limited`, `missing_test_data`, `validation_mismatch`.

### D4 — Reproducibilidad con `--seed`

- Pasar `--seed` (o `--generation-deterministic`) para runs idénticos.

### D5 — Evidencia JUnit

- `--report junit` + `upload-artifact if: always()`.

## Threat model (N/A — documentación CI)

- Tokens y credenciales efímeras de test se manejan con `::add-mask` + `$GITHUB_ENV` (ci.yml:4698-4701); no se exponen en logs.
- PRs de fork: `pull-requests: write` no expone secrets; el job falla antes del login si faltan credenciales.
- Riesgo de comentario de PR desde forks: mitigado por el login fallido (exit ≠ 0 antes del comentario).

## Migración / Rollback:

- Sin cambios de app. Rollback = revertir el commit.
