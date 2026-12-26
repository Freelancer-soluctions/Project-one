# Stage 7 — Budget guard, synthetic monitoring y acceptance record

Cubre los changes `ci-stage7-ci-budget-guard`, `ci-stage7-synthetic-monitoring` y
`ci-stage7-acceptance-record`. Complementa `docs/ci-cd/stage7-e2e-regression.md`.
Los jobs viven en `.github/workflows/deploy.yml` (Stage 7) y las decisiones de
synthetic monitoring en `.github/workflows/synthetic-monitoring.yml`.

## 1. Budget guard (`governance-ci-budget-check`)

- **Bloqueante desde día 1**: falla (exit 1) si el presupuesto se agota/excede o si
  no puede determinar visibilidad/uso (fail-closed).
- **Repo público**: runners estándar gratis → pass-through (exit 0), sin llamada de
  billing. `scripts/ci/ci-budget-guard.mjs` detecta visibilidad vía API
  (`GET /repos/{owner}/{repo}`).
- **Repo privado**: umbral **$12/mes a $0.006/min Linux 2-core ≈ 2.000 min/mes**.
  Uso mensual vía API de billing (`GET /orgs/{owner}/settings/billing/actions`,
  fallback `GET /users/{owner}/settings/billing/actions`) o override
  `vars.CI_USAGE_MINUTES` / secreto equivalente cuando el token del workflow no
  tenga permiso de billing; si nada responde, falla en cerrado.
- **Redondeo**: cada duración se redondea hacia arriba al minuto (3.2 min → 4 min).
  El job planifica `PLANNED_MINUTES` (default 35, overridable con
  `vars.STAGE7_PLANNED_MINUTES`) porque la duración del run actual solo está
  disponible al finalizar.
- **Gate preventivo**: `governance-ci-budget-check` es `needs` de
  `testing-e2e-regression` y de `monitoring-synthetic-probe`, así que se evalúa
  antes de lanzar la regresión E2E. `stage7-testing-complete` lo incluye en sus
  `needs` (veredicto estricto, sin skips autorizados).
- **Condición de mitigación / re-evaluación**: en repo público el guard es un
  no-op documentado; si el repo pasa a privado, el guard lo detecta en el siguiente
  run y aplica los umbrales automáticamente. Si cambia el pricing de GitHub Actions,
  actualizar constantes y pruebas del script. Si el presupuesto privado se agota,
  mitigar reduciendo jobs pesados o ampliando presupuesto; el guard bloquea hasta
  entonces.
- **Pruebas**: `scripts/ci/ci-budget-guard.test.mjs` (`npm run test:scripts`),
  incluye redondeo, pass-through público, umbral privado, agotamiento y fail-closed.
- **Extensión cross-stage (`ci-budget-cross-stage`)**: el mismo guard contabiliza
  los jobs programados de Stage 8/11 —soak (`stage8-soak.yml`), synthetic
  (`synthetic-monitoring.yml`), Prowler (`scheduled-security.yml`), rescan
  (`trivy-digest-daily.yml`, entrada desde `digest-rescan.mjs` `budgetEntry`) y
  mutation (`coverage-mutation-nightly.yml`)— contra el límite cross-stage de
  **2.000 min/mes** (`CROSS_STAGE_MONTHLY_BUDGET_MINUTES`). En repo privado
  **falla en cerrado** si el total excede; en repo público los runners son gratis
  y el total se reporta como informativo. El peor caso actual suma **12.530
  min/mes** (mutation 9.000 + synthetic 1.800 + soak 1.460 + rescan 150 + Prowler
  120), por lo que un repo privado falla hasta ajustar crons/timeouts o decidir
  un presupuesto mayor. Pruebas: `scripts/ci/ci-budget-cross-stage.test.mjs`;
  trazabilidad: `docs/traceability/ci-budget-cross-stage.md`. El comando local
  acepta `REPO_VISIBILITY` y `USAGE_MINUTES` para verificar sin llamar a la API.

## 2. Synthetic monitoring (`monitoring-synthetic-probe` + workflow)

- **Decisión Checkly Hobby**: NO se usa para producción. El plan Hobby se describe
  como "personal projects and learning" y sus términos no cubren monitoreo de
  producción. Solo sería viable con confirmación escrita de Checkly o upgrade a
  Starter (de pago).
- **Decisión Datadog Synthetics**: NO se usa. Pricing oficial: $12/1.000 browser y
  $5/10.000 API (anual); $18 y $7,20 on-demand, más costos de hosts/APM/logs.
  No viable sin presupuesto.
- **Decisión Playwright**: workflow `.github/workflows/synthetic-monitoring.yml`
  reutiliza los tests `@smoke` (mismos specs, sin duplicar) contra
  `secrets.PROD_URL` (`BASE_URL`), instala navegadores con
  `npx playwright install --with-deps` y sube evidencia con `if: failure()`.
- **Frecuencia**: **cada 6 horas** (`0 */6 * * *`): 4 runs/día × 30 días × ~5 min =
  **~600 min/mes** (≤ 2.000 min de presupuesto). Cada hora sería
  24 × 30 × 5 = **3.600 min/mes > 2.000 min**; el probe falla en cerrado en ese caso.
- **Stage 7 valida scaffolding**: `monitoring-synthetic-probe` (needs:
  `governance-ci-budget-check`) ejecuta `scripts/ci/synthetic-monitoring-probe.mjs`:
  verifica existencia del workflow, cron y frecuencia, gate
  `if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'`, reutilización de
  `--grep @smoke`, instalación de navegadores, artifact `if: failure()` y que los
  specs `@smoke` consumen fixtures aislados (`fixtures/test-data`). No activa cron
  productivo. El pase de `@smoke` contra staging lo cubre `testing-smoke-journeys`.
- **Activación en Stage 11**:
  1. Descomentar el bloque `schedule:` en `.github/workflows/synthetic-monitoring.yml`
     (`- cron: '0 */6 * * *'`).
  2. Configurar la variable de repositorio `SYNTHETIC_MONITORING_ENABLED=true`.
  3. Verificar `PROD_URL`, `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD` configurados.
  4. Ajustar/actualizar el probe si cambia la frecuencia (debe seguir ≤ 2.000 min/mes).
- **Pruebas**: `scripts/ci/synthetic-monitoring-probe.test.mjs`
  (`npm run test:scripts`), incluye 6h OK, cada hora falla, gate ausente,
  `@smoke` ausente y fixtures ausentes.

## 3. Acceptance record (`governance-acceptance-record`)

- **UAT automatizado con IDs**: tests Playwright etiquetados `@RN-xxx`
  (`e2e/uat/uat-requirements.json` mapea requisitos a tags y títulos; incluye
  `RN-AUTH-001/002/003`, `RN-DASH-001`, `RN-USR-001`, `RN-ORD-001/004/009`,
  `RN-SP-008`, mapeados a reglas/RTM existentes). Ver `docs/quality/uat-checklist.md`.
- **Checklist manual firmado**: `docs/quality/uat-signoff.json` con `approvedBy`,
  `approvedAt` ISO y `checklist[].checked=true`. El job usa el Environment
  **`staging-acceptance`** (configurar required reviewers en GitHub) para el
  sign-off con trazabilidad nativa (quién/cuándo); el archivo firmado aporta el
  checklist de negocio.
- **Job fail-closed**: `governance-acceptance-record` (needs:
  `testing-e2e-regression`, `if: always()`) descarga
  `evidence-e2e-regression-<run_id>`, ejecuta `scripts/ci/acceptance-record.mjs` y
  falla si falta sign-off, hay un ítem sin marcar, un requisito no está cubierto o
  un test etiquetado falló/se skipeó. Escribe `acceptance-record.json` siempre y
  sube el artifact **`acceptance-record-<run_id>`** (retención 90 días) con el
  registro, el sign-off y el manifiesto.
- **Integración agregador**: `stage7-acceptance-complete` tiene `needs:
[stage7-testing-complete, governance-acceptance-record]` (estricto, sin skips);
  `stage7-complete` incluye ambos agregadores.
- **SoD (separación de funciones)**: el job pasa `ACTOR` (`github.actor`), `AUTHOR`
  (autor del PR/commit) y `RUN_ID`. El record guarda `manual.approver`,
  `manual.approver_actor`, `manual.timestamp` y `author`. Si aprobador = autor, se
  registra `sodException` (formato waiver register: `owner`, `deadline` = aprobación
  - 90 días, `reason` AC-5, `created`, `mandatory`) en el mismo artifact. Es
    obligatoria solo si un cliente/auditor exige AC-5 (`vars.SOD_AC5_REQUIRED=true`
    la marca `mandatory: true`). Stage 9 (`--verify`) falla cerrado si aprobador = autor
    y falta la excepción, o si falta `owner`/`deadline`/`reason`. El record + manifiesto
    (`uat-requirements.json`) viajan en el artifact para UAT gate, Compliance evidence
    archive y consolidación del audit trail.
- **Consumo Stage 9**: `deploy-production` tiene `needs:
[deploy-staging, governance-acceptance-record]` y antes de desplegar descarga el
  artifact `acceptance-record-<run_id>` y ejecuta
  `node scripts/ci/acceptance-record.mjs --verify <record>` (ver contrato en
  `docs/quality/test-evidence-convention.md` §5.1). No re-ejecuta UAT.
- **Pruebas**: `scripts/ci/acceptance-record.test.mjs` (`npm run test:scripts`).
