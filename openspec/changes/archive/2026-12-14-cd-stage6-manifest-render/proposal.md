# Change: cd-stage6-manifest-render

## Why

Stage 6 requires "Manifest render + apply" with automatic rollback. Today the "manifest" is an inline JSON in the workflow (`register-task-definition`), with no versioned render. The decision A (push) vs B (pull/GitOps) is pending and only applies if the platform migrates to Kubernetes.

## What Changes

- **Decision gate**: record A vs B **and** ECS vs K8s (explicit decision task with outcome; tasks for non-chosen branch marked conditional/blocked, never executed).
- **If ECS (recommended bridge)**: versioned task-def template + envsubst/jq render + apply with rollback (ECS circuit breaker already exists). No Helm/ArgoCD.
- **If K8s (option A push)**: Helm chart under `helm/` + `helm upgrade --install --wait --rollback-on-failure` (Helm 4; `--atomic` alias deprecated in upgrade, **removed** in `helm install`; `--wait` takes watcher/legacy values). No `--atomic`.
- **If K8s (option B pull)**: separate config repo + digest commit + ArgoCD reconciles; gate `gh attestation verify` **before** the config-repo commit; Policy Controller (Kyverno/OPA) as in-cluster backup.
- **Gate (all branches)**: `gh attestation verify` before apply (and before config-repo commit for B), fail-closed.
- **Rollback per branch**: ECS circuit breaker (re-assert per stage-6 §6), Helm `--rollback-on-failure`, `git revert`/ArgoCD policy for B.
- **Secrets boundary**: secrets injection → `cd-stage6-secrets-config`; render never inlines secret values.
- **Config-repo security (option B only)**: direct push vs PR, token scope (`contents: write` scoped to config repo), branch protection on config repo.

## Non-Goals (scope boundary)

- Changing the deploy image reference from tag to digest (→ C2 `cd-stage6-deploy-by-digest`).
- Re-enabling the workflow or concurrency changes (→ C1 `cd-stage6-pipeline-activation`).
- Secrets injection (→ C7 `cd-stage6-secrets-config`).
- IaC/Terraform provisioning (→ C5 `cd-stage6-iac-terraform`).
- Feature flags (→ C4 `cd-stage6-feature-flags-init`).

## Impact

- Affected specs: new capability `manifest-render-apply` (ADDED requirements: determinista/fail-closed render, gate-before-apply, rollback-on-failure con circuit breaker ECS). Las ramas K8s están en la sección "Deferred" de la delta spec, sin requisitos.
- Affected code: `.github/workflows/deploy.yml`, `deploy/ecs/`, `scripts/ci/render-task-definition.mjs`
- Esfuerzo: **M–L** per chosen branch (L+ if attempting multiple branches)
- Bloqueante para: ninguno (C1+C2 ya dan deploy funcional)

## Dependencies

- C1 (`cd-stage6-pipeline-activation`) — workflow must be enabled.
- C2 (`cd-stage6-deploy-by-digest`) — digest for render input.
- Stage 5 attestation precondition (attestations published by `build.yml` `attest` job; `--signer-workflow` path).
- K8s cluster provisioning (if K8s chosen) — extend C5 or declare as out-of-repo hito (C5 provisions ECS, not K8s).

## Risks

- Building multiple branches wastes effort (decision gate prevents this).
- Option B push-to-config-repo security posture unspecified (token scope, branch protection).
- Helm 4 flag rename confusion (`--atomic` removed in `helm install`).

## Decisions (2026-12-11)

**Plataforma: ECS Fargate (rama "bridge"). Push (A) desde el pipeline; la rama
K8s (A con Helm y B con config-repo/ArgoCD) queda documentada y bloqueada, sin
código.**

| Decisión     | Elegido                                                                           | Alternativa y por qué no                                                                                            |
| ------------ | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Plataforma   | ECS Fargate                                                                       | K8s no existe en la cuenta ni lo provisiona C5; migrar sería otro change, no renderizar el manifest.                |
| Push vs pull | Push desde `deploy.yml`                                                           | No hay cluster ni repo de config; ArgoCD/Kyverno serían infraestructura y plano de rollback nuevos.                 |
| Render       | Template versionado + `scripts/ci/render-task-definition.mjs`                     | JSON inline (estado actual) no es auditable ni testeable; `envsubst` rompe valores con comillas y no valida digest. |
| Gate         | `gh attestation verify` repetido en `deploy-staging` antes de registrar           | Confiar solo en `transfer-gate` deja el gate a un job de distancia del mutate; repetirlo es barato y fail-closed.   |
| Rollback     | Circuit breaker ECS (`enable=true,rollback=true`) + re-deploy del commit anterior | Helm `--rollback-on-failure` / `git revert` son de las ramas K8s descartadas.                                       |

Alcance adicional: **producción no se migra a template en este change** (Stage
10); su JSON inline sigue en `deploy.yml` y se reemplazará con el mismo
script/template cuando se aborde. El script ya es reutilizable para ese
entorno; el template de producción
(`deploy/ecs/task-definition.production.template.json`) **no existe todavía**:
se crea en Stage 10 con cpu/memoria y log group de producción.

Implementación: `deploy/ecs/task-definition.staging.template.json`,
`scripts/ci/render-task-definition.mjs` (+ tests), y los steps `Render`,
`Upload rendered task definition` y `Verify build attestation before apply` de
`deploy-staging`. Detalle: `docs/ci-cd/stage-6-manifest-render.md`.

## Blocking from day 1

- Rendered task definition must pass schema validation.
- Attestation verification must succeed before apply.
- Negative test: tampered manifest → apply blocked (fail-closed).
