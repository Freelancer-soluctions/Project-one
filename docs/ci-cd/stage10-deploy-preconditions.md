# Stage 10 — Deploy Preconditions

Change `cd-stage10-deploy-preconditions`. **Bloqueante.** Implementa el item 1
de la caja DEPLOY Stage 10 (§14.9 y diagrama §23.3).

## 1. Reglas (fail-closed)

El job `cd-stage10-deploy-preconditions` corre con
`needs: [cd-stage9-acceptance-verification]` e `if: success()` (NO
`if: always()`). Verifica antes de aplicar:

1. **Igualdad de digest (D1)**: digest del candidato == digest del record PASS
   de Stage 9 == digest desplegado en staging (sin rebuild). Cualquier
   diferencia o digest ausente → FAIL.
   - En el workflow, si no se pasan `STAGE10_CANDIDATE_DIGEST` /
     `STAGE10_STAGING_DIGEST`, el script toma el digest del report PASS de
     Stage 9 (`reference.digest`), que `cd-stage9-acceptance-verification`
     genero contra `needs.deploy-staging.outputs.digest`. Si se pasan, la
     comparacion es byte a byte.
2. **Attestation verify (D2)**: provenance + SBOM SPDX + SBOM CycloneDX verdes
   para el digest (`gh attestation verify` con `--signer-workflow
<repo>/.github/workflows/build.yml --source-ref refs/heads/main
--deny-self-hosted-runners`). Issuer debe ser
   `https://token.actions.githubusercontent.com` y el signer workflow el del
   build. Reutiliza `evaluateAttestationVerify` de
   `scripts/ci/attestation-verify.mjs`.
3. **Record vigente (D3)**: report PASS de Stage 9
   (`kind: stage9-acceptance-verification`, `verdict: PASS`) con el mismo
   commit SHA y digest del candidato y edad maxima (default 30 dias,
   `STAGE10_RECORD_MAX_AGE_DAYS`). Vencido, de otro commit/digest o no PASS →
   FAIL.
4. **Probe OIDC (D4)**: el rol OIDC de produccion se crea solo tras un job de
   prueba que captura el sub real. El gate exige `probeVerified: true`
   (`STAGE10_OIDC_PROBE_VERIFIED`), `aud = sts.amazonaws.com` y un sub
   valido `repo:<owner>/<repo>:environment:production` (o ref main). Si el
   repo se creo despues de 2026-07-15, el sub debe incluir IDs inmutables
   (`repo:<owner>@<owner_id>/<repo>@<repo_id>:environment:production`).
5. **Credenciales separadas (D5)**: roles distintos de plan (read-only) y
   apply (mutacion); un solo rol o rol ausente → FAIL. El rol apply solo se
   asume despues del gate de Stage 9 (`needs:
[cd-stage9-acceptance-verification]`, `if: success()`).
6. **Concurrencia (D6)**: `deploy-production` usa
   `concurrency.group: deploy-production`, `cancel-in-progress: false` y
   `queue: single | max`. Un segundo deploy queda encolado; nunca cancela el
   activo.

## 2. Reconciliacion con `deploy-production` (D7, task 1.3)

`deploy-production` conserva sus checks existentes (acceptance record de
Stage 7, release readiness report, pin de digest en task definition) sin
duplicarse. Este job **no** repite esos checks: consume el report PASS de
`cd-stage9-acceptance-verification` (artifact
`evidence-stage9-acceptance-verification-<run_id>`) y añade attestation
verify, probe OIDC, separacion de roles plan/apply y verificacion de
concurrencia.

## 3. Script

`scripts/ci/deploy-preconditions.mjs`:

- Exporta `evaluateDigestEquality`, `evaluateAttestations`,
  `evaluateRecordVigente`, `evaluateOidcProbe`, `evaluateCredsSeparation`,
  `evaluateConcurrency`, `loadDeployProduction`, `evaluateGate`.
- Entradas: `--record <json>` (obligatorio), `--attestation-results <json>`
  (obligatorio), `--candidate-commit <sha>` (o `STAGE10_CANDIDATE_COMMIT` /
  `GITHUB_SHA`), `--candidate-digest`, `--staging-digest` (o env), `--plan-role-arn`,
  `--apply-role-arn`, `--oidc-sub`, `--oidc-aud`, `--oidc-probe-verified`,
  `--repo-created-after-cutoff`, `--max-age-days`, `--workflow
.github/workflows/deploy.yml`, `--expected-issuer`, `--expected-workflow`,
  `--now`, `--out` (default `stage10-reports/deploy-preconditions.json`).
- Salida: reporte `kind: cd-stage10-deploy-preconditions` con `verdict`
  (`PASS | FAIL`), `checks` (`digest`, `record`, `attestation`, `oidc`,
  `creds`, `concurrency`), `errors`.
- Exit: 0 PASS, 1 FAIL, 2 error de uso.

## 4. Job en `deploy.yml`

- `cd-stage10-deploy-preconditions`: `needs:
[cd-stage9-acceptance-verification]`, `if: success()`,
  `timeout-minutes: 10`, `permissions: { contents: read, actions: read,
packages: read }`.
- Descarga el artifact de Stage 9, genera las verificaciones de attestation
  con `gh attestation verify`, ejecuta el script y sube
  `evidence-stage10-deploy-preconditions-<run_id>` (90 dias).
- Variables usadas: `vars.STAGE10_CANDIDATE_DIGEST`,
  `vars.STAGE10_STAGING_DIGEST`, `vars.STAGE10_PLAN_ROLE_ARN`,
  `vars.STAGE10_APPLY_ROLE_ARN`, `vars.STAGE10_OIDC_SUB`,
  `vars.STAGE10_OIDC_AUD`, `vars.STAGE10_OIDC_PROBE_VERIFIED`,
  `vars.STAGE10_REPO_CREATED_AFTER_CUTOFF`,
  `vars.STAGE10_RECORD_MAX_AGE_DAYS`.
- Agregador: membership en `stage10-deploy-preconditions` (owner
  `cd-stage10-deploy-aggregator-topology`).

## 5. Pruebas

`scripts/ci/deploy-preconditions.test.mjs`: digest igual/diferente/ausente;
attestation OK, fallo, faltante, issuer/workflow distinto, digest distinto,
payload ausente; record vigente, vencido, otro commit/digest, no PASS, kind
distinto; OIDC probe verificado/no verificado, aud invalido, sub invalido,
IDs inmutables; plan/apply separados/mismo rol/ausente/sin Stage 9;
concurrencia single/max/`cancel-in-progress: true`/grupo invalido/ausente y el
`deploy-production` real; gate (smoke valido → PASS, derivacion de digests) y
CLI (PASS 0, digest/attestation/record vencido → 1); wiring del job en
`deploy.yml`.

## 6. Limites

- No hay AWS/GHCR ni artifacts reales en este entorno: `gh attestation verify`
  y el probe OIDC real no se ejecutaron. La logica se probo con fixtures y el
  job se valida estaticamente (actionlint + parseo YAML).
- El probe OIDC real (captura del sub con IDs inmutables) es un job de prueba
  documentado en `docs/ci-cd/secrets-management.md` §10; debe ejecutarse una
  vez en GitHub Actions para fijar `vars.STAGE10_OIDC_SUB` y
  `vars.STAGE10_OIDC_PROBE_VERIFIED=true`.
- El wiring completo al deploy a produccion (agregadores `stage10-deploy-*`)
  depende de `cd-stage10-deploy-aggregator-topology`.
