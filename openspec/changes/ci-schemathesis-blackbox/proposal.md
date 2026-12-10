## Why

La guía `docs/ci-cd/ci-cd-pipeline-empresarial.md` (§23.3, Stage 4 — POST-BUILD INTEGRATE) exige una **capa negra sobre la imagen del Stage 3** (digest igual, sin rebuild) que valide el contrato OpenAPI con Schemathesis. Hoy no existe: `api-contract-linting` solo hace lint estático del spec (Spectral), y no hay ningún job que ejecute Schemathesis contra la imagen construida. Sin esto, la capa negra da falsa sensación de cobertura y los 401/403/429/404 pasan silenciosamente (falso verde).

## What Changes

- **Job Schemathesis en Stage 4 (POST-BUILD)**: ejecuta `schemathesis run` contra la imagen del Stage 3 (digest igual, no rebuild), en un contenedor efímero levantado por el job.
- **Fail-closed**: exit 1 (check falló o bug) y exit 2 (no pudo ejecutar nada) → fallo del job. `--seed`/`--generation-deterministic` para reproducibilidad; `--report junit` para evidencia.
- **`fail-on` warnings**: listar `missing_auth`, `rate_limited`, `missing_test_data`, `validation_mismatch` para que los 401/403/429/404 no pasen silenciosamente.
- **Artifact JUnit**: subir el reporte como artifact (insumo de Stage 9).
- **Resumen de cobertura en el PR**: la Action oficial publica el schema coverage summary como comentario de PR (requiere `pull-requests: write`).
- **BREAKING**: No aplica — es tooling de testing y CI; no cambia contratos de API ni flujos de la app.

## Capabilities

### New Capabilities

- `ci-schemathesis-blackbox`: Capa negra OpenAPI con Schemathasis contra la imagen del Stage 3 (digest igual, sin rebuild), fail-closed (exit 1/2), reproducible (`--seed`), JUnit, `fail-on` warnings, evidencia para Stage 9.

### Modified Capabilities

- Ninguna: `api-contract-linting` (Spectral) queda intacto; este change añade la ejecución dinámica encima.

## Systemic wiring (Stage 4 conventions)

> Convención centralizada: [`docs/ci-cd/stage4-wiring-conventions.md`](../../../docs/ci-cd/stage4-wiring-conventions.md) (change `ci-stage4-wiring-conventions`).

- **Agregador**: el job SHALL entrar en `needs` de `postbuild-security-complete` (ci.yml) y autorizar su path-scope en
  `scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-tests`), con tests `npm run test:scripts`.
- **Consumo del artefacto**: SHALL consumir `transfer-package` (tar → `docker load`), mismo patrón que `image-boot-smoke`
  (ci.yml:3784–3900), con polling al run de Build y presupuesto testado en `workflow-polling-budget.test.mjs`. No "digest
  publicado" (eso es Stage 5).
- **Evidencia**: SHALL adoptar la convención `evidence-<job>-<run_id>` de `ci-test-evidence` (naming, retención ≤400 días
  en GH, export externo para 7 años, contenido mínimo JUnit).
- **Flaky**: los security gates NO se cuarentenan (§23.3, protected paths).

## Impact

- **`ci.yml`**: nuevo job en Stage 4 (POST-BUILD) que levanta la imagen del Stage 3 y ejecuta Schemathasis.
- **Artifact JUnit** subido con `if: always()` y retención corta.
- **No afecta**: producción, staging, ni flujos de la aplicación.

## Non-goals

- No reemplaza `api-contract-linting` (Spectral) — son complementarios (estático vs dinámico).
- No añade DAST (va en Stage 7).
- No toca las cajas SECURITY/QUALITY del Stage 4.

## Riesgos

- **Falso verde por warnings no listados**: mitigado con `fail-on` explícito.
- **Costo de tiempo**: Schemathasis puede ser lento; acotar con `--max-examples` y timeouts.
- **Dependencia del transfer-package (Stage 3)**: el job necesita el `transfer-package` (tar) del Stage 3; si el Stage 3
  falla, este no corre (polling al run de Build con presupuesto testado). No usa "digest publicado" (eso es Stage 5).

## Dependencias

- Depende de Stage 3 (imagen construida + digest disponible).
- Depende de `apps/server/openapi.yaml` (ya existe, usado por `api-breaking-changes`).
- No depende de otros changes abiertos.
