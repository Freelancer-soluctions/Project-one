# Stage 11 — Daily Digest Rescan (Trivy)

Change `ci-stage11-digest-rescan-daily`. **Bloqueante** (mismo posture que el
gate Trivy de `build.yml`).

## 1. Regla

Un cron diario re-escanea los digests desplegados (staging y producción) con
Trivy para detectar CVEs publicados después del release:

- **Cron**: `0 3 * * *` (diario) + `workflow_dispatch`.
- **Presupuesto**: ~5 min/día ≈ **150 min/mes** (≤ 2.000 min/mes). Se cuenta en
  el presupuesto cross-stage (`ci-budget-cross-stage`); la entrada está en
  `scripts/ci/digest-rescan.mjs` (`budgetEntry`).
- **Trivy HIGH/CRITICAL blocking**: `severity: HIGH,CRITICAL`, `exit-code: 1`,
  `ignore-unfixed: true`. Un hallazgo HIGH/CRITICAL con fix hace fallar el
  rescan.
- **Fail-closed**: sin `vars.AWS_ROLE_ARN`, sin `vars.AWS_ACCOUNT_ID`, o si no
  se puede resolver el digest desplegado de `project-one-staging/api` o
  `project-one-prod/api`, el job falla.

## 2. Workflow

`.github/workflows/trivy-digest-daily.yml`, job `trivy-digest-daily`:

- `schedule` diario (`0 3 * * *`) + `workflow_dispatch`.
- `harden-runner`, `checkout` (sin credenciales persistidas), OIDC
  (`id-token: write`) con `vars.AWS_ROLE_ARN`.
- Resuelve el digest desplegado: `aws ecs describe-services` → task definition
  → `containerDefinitions[0].image` → valida que la ref esté fijada por digest
  (`repo@sha256:<64 hex>`) con `scripts/ci/digest-rescan.mjs --check-ref`.
- Dos pasos `aquasecurity/trivy-action` (SHA `ed142fd0…`, v0.36.0) sobre la ref
  de staging y la de producción (`scan-type: image`, `image-ref` por digest).
- Sube `evidence-trivy-digest-daily-<run_id>` (`if: always()`, retención 90
  días) con `trivy-staging.sarif` y `trivy-prod.sarif`.

## 3. Script

`scripts/ci/digest-rescan.mjs`:

- `assertDigestRef(ref)` / `normalizeImageRefs(refs)`: exigen
  `repo@sha256:<64 hex>`, rechazan tags y digests inválidos.
- `computeRescanBudget({ workflowText })`: lee el cron del workflow y calcula
  `runsPerDay`, `minutesPerDay`, `minutesPerMonth` y `withinBudget`.
- `budgetEntry()`: entrada `{ job: 'trivy-digest-daily', cron, runsPerDay,
minutesPerRun, minutesPerDay, minutesPerMonth }` para el guard cross-stage.
- CLI: `--check-ref <ref>` y `--budget [--workflow path]`.

## 4. Pruebas

`scripts/ci/digest-rescan.test.mjs`: refs fijadas por digest (rechaza tags),
normalización/dedupe, cadencia diaria 5 min/día y 150 min/mes, entrada de
presupuesto, fail-closed sin cron, y wiring del workflow (cron diario,
workflow_dispatch, ECS staging+producción, Trivy HIGH/CRITICAL `exit-code: 1`,
refs por digest, artifact 90 días, OIDC y fallo sin AWS).
