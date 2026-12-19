# Stage 9 — Aggregator Topology

Change `cd-stage9-aggregator-topology`. Topología de los 5 agregadores de
Stage 9 en `scripts/ci/stage-aggregator-verdict.mjs` y
`.github/workflows/deploy.yml` (región `STAGE 9 AGGREGATORS`).

## 1. Modos

`stage9-testing`, `stage9-performance`, `stage9-governance`,
`stage9-security`, `stage9-complete`. Todos tienen skip set vacío
(`DISABLED_JOBS`/`ALLOWED_SKIP` = `new Set()`): ningún skip está autorizado.
Un `failure`, `cancelled` o `skipped` en un `needs` tinte el agregador (exit 1).
Stage 9 es el gate final antes del deploy a producción.

## 2. Jobs (`deploy.yml`)

| Job                  | name                         | needs                                                                                       | Estado actual                                                                                                                                                                                                    |
| -------------------- | ---------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stage9-testing`     | Stage 9 Testing Complete     | `cd-stage9-acceptance-verification`                                                         | Activo (change `cd-stage9-acceptance-verification`); `cd-stage9-evidence-archive` vive en `stage9-governance` cuando aterrice (sin duplicar)                                                                     |
| `stage9-performance` | Stage 9 Performance Complete | `cd-stage9-performance-verification`                                                        | Activo: verificación del record de performance de Stage 8 (`cd-stage9-performance-verification`, fail-closed: integridad SHA-256, enlace exacto, soak reciente, baseline no aflojado, veredicto)                 |
| `stage9-governance`  | Stage 9 Governance Complete  | `cd-stage9-evidence-archive`, `cd-stage9-governance-gate`                                   | Activo: archive (`cd-stage9-evidence-archive`) + governance gate A→B→C fail-closed (`cd-stage9-governance-gate`); el approval humano (`stage9-approval-gate.yml`, workflow_dispatch) alimenta la fase B          |
| `stage9-security`    | Stage 9 Security Complete    | `cd-stage9-policy-waf-ingress`, `cd-stage9-security-gate`, `cd-stage9-pentest-verification` | Activo: policy WAF Ingress (`cd-stage9-policy-waf-ingress`) + security gate DAST/Prowler (`cd-stage9-security-gate`) + pentest evidence verification (`cd-stage9-pentest-verification`, condicional fail-closed) |
| `stage9-complete`    | Stage 9 Complete             | `stage9-testing`, `stage9-performance`, `stage9-governance`, `stage9-security`              | Enganchado a `deploy-production.needs`                                                                                                                                                                           |

Patrón común: `if: always()`, `runs-on: ubuntu-latest`,
`timeout-minutes: 5`, `permissions: { contents: read }`, harden-runner +
checkout + step `node scripts/ci/stage-aggregator-verdict.mjs <modo>` con
`NEEDS: ${{ toJSON(needs) }}`.

## 3. Raíz

`deploy-production.needs` incluye `stage9-complete`: el deploy a producción
no procede si algún agregador de Stage 9 falla. Sin ciclo: los gates de
Stage 9 dependen de `deploy-staging`/Stage 7, no de `deploy-production`.

## 4. Pruebas

`scripts/ci/stage-aggregator-verdict.test.mjs`: casos por modo (success → 0,
failure → 1, cancelled → 1, skip → 1) para los 5 modos; wiring de los 5 jobs
en `deploy.yml` (región, `if: always()`, `timeout-minutes: 5`, verdict step);
`needs` de `stage9-complete`; enganche a `deploy-production.needs` sin ciclo;
escenarios de spec (`stage9-testing` con el gate UAT; `stage9-complete` ante
fallo de cualquier sub-agregador); smoke CLI de `stage9-testing`.
