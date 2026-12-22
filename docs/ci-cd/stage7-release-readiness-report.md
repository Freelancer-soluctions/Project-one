# Stage 7 — Release Readiness Report

Cubre el change `ci-stage7-release-readiness-report`. Complementa
`docs/ci-cd/stage7-e2e-regression.md` y `docs/ci-cd/stage7-governance.md`.

## 1. Job `governance-release-readiness-report`

- Vive en `.github/workflows/deploy.yml` (Stage 7).
- `needs: [stage7-complete]`, `if: always()`: corre aunque los gates fallen para
  emitir evidencia y veredicto FAIL. Es bloqueante (exit 1 si FAIL).
- `permissions: contents: read, actions: read`; `timeout-minutes: 10`;
  `step-security/harden-runner` (SHA-pinned); `actions/checkout` con
  `persist-credentials: false`; acciones SHA-pinned.
- Recolecta resultados de jobs del run vía API de Actions (`stage7-jobs.json`) y
  evalúa las secciones:
  - **Functional (E2E / smoke)**: smoke journeys, E2E regression, acceptance
    record, agregadores testing/acceptance.
  - **Security (DAST, cloud posture)**: DAST active scan, API authz A/B,
    rate-limit burst, agregador security. Cloud posture (Prowler,
    `scheduled-security.yml`) es **ADVISORY** y enlaza al workflow programado.
  - **Quality (a11y, visual)**: auditoría a11y y agregador quality. Visual
    regression se reporta como `NOT RUN` hasta que aterrice
    `ci-stage7-visual-regression`.
- Veredicto: **PASS** solo si `stage7-complete` es `success` y las tres
  categorías son PASS. Cualquier `failure`, `cancelled`, `skipped` o gate ausente
  produce FAIL y `exit 1` (fail-closed).

## 2. Salidas (artifact `evidence-release-readiness-<run_id>`, 90 días)

- `readiness.json`: `verdict`, `generatedAt`, `commitSha`, `imageDigest`,
  `runId`, `runUrl`, `environment`, `stage7Complete`, `categories` (con gates,
  conclusión y URL de job/artifact), `acceptance` y `reasons`.
- `release-readiness-summary.md`: job summary markdown (≤1 MiB; añadido a
  `$GITHUB_STEP_SUMMARY`) con tablas por sección y **enlaces al run/artifact**
  que respalda cada resultado.
- `waiver-register.json`: entradas de `docs/quality/waivers.json` (schema
  `{ id, type, description, owner, deadline, reason, created }`), tests en
  cuarentena de `.github/flaky-quarantine.yml` (owner, deadline = date + 90 días,
  reason), excepción SoD del acceptance record, y referencias por run ID a
  fingerprints a11y (baseline `e2e/a11y-baseline.json`) y al artifact DAST.
- `evidence-manifest.json`: commit SHA, image digest, deployment/run ID,
  entorno, fecha y **SHA-256 calculado localmente** de `readiness.json`,
  `release-readiness-summary.md` y `waiver-register.json`. Sin firma: la firma
  se difiere a Stage 5/10 (cosign/Rekor); el SHA-256 da tamper-evidence.

## 3. Acceptance record y SoD

- Descarga `acceptance-record-<run_id>` (TESTING) y consume el UAT sign-off y
  el `complete`; **no re-ejecuta UAT**.
- Si el acceptance record trae `sodException`, se reutiliza tal cual (no se
  duplica). Si el aprobador coincide con el autor del cambio y no existe, se
  registra la excepción con owner, deadline (+90 días) y reason (AC-5; solo
  obligatoria si el cliente/auditor la exige).

## 4. Consumo en Stage 9 y security gate

`deploy-production` depende de `governance-release-readiness-report`, descarga
`evidence-release-readiness-<run_id>` y ejecuta
`node scripts/ci/release-readiness-report.mjs --verify-readiness ... --verify-manifest ...`:
exige verdict PASS y re-calcula SHA-256 del manifest (fail-closed).

- **Security gate de Stage 9**: `deploy-production` también consume el
  veredicto de seguridad a través de la cadena
  `deploy-production → governance-release-readiness-report → stage7-complete →
stage7-security-complete` (DAST, API authz A/B, rate-limit burst). El
  `readiness.json` solo es PASS si `stage7-complete` es `success` y la categoría
  **Security** es PASS. Por tanto un fallo de DAST o BOLA/BFLA en Stage 7 hace
  FAIL el reporte, `--verify-readiness` sale con código 1 y
  `deploy-production` no se ejecuta (fail-closed, sin promoción a producción).
- El job `deploy-production` no re-ejecuta DAST/BOLA ni repite el UAT: consume
  los artefactos producidos en Stage 7 (`evidence-*` y `acceptance-record-*`).

## 5. Pruebas

`scripts/ci/release-readiness-report.test.mjs` (`npm run test:scripts`):
PASS/FAIL, gate fallido, categoría NOT RUN, enlaces, manifest SHA-256
(anti-tamper y sin firma), waivers (owner/deadline/reason, fail-closed), SoD
consumido sin duplicar, wiring del workflow y retención 90 días.
