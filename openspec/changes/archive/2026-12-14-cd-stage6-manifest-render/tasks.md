# Change: cd-stage6-manifest-render

## Tasks

### 1. Decision gate

- [x] 1.1 Record A vs B and ECS vs K8s decision (explicit decision task with outcome). — `proposal.md` §Decision record + `docs/ci-cd/stage-6-manifest-render.md` §1: ECS Fargate, push (A); K8s descartado.
- [x] 1.2 Mark tasks for non-chosen branches as conditional/blocked (never executed). — Tareas 2.2, 2.3, 3.2, 3.3, 4.2, 4.3 y 5.2 marcadas N/A (rama K8s A/B); no se creó `helm/` ni config repo.
- [x] 1.3 Document the decision rationale in proposal.md (Non-Goals updated accordingly). — Propuesta con tabla de decisiones y nota de alcance: producción sigue inline hasta Stage 10.

### 2. Render (per chosen branch)

- [x] 2.1 **ECS (bridge):** create versioned task-def template + envsubst/jq render to versioned artifact. — `deploy/ecs/task-definition.staging.template.json` + `scripts/ci/render-task-definition.mjs` (sustitución sobre el JSON parseado, no `envsubst`); artifact `task-definition-staging-<sha>` en `deploy-staging`.
- [ ] 2.2 **K8s-A:** create Helm chart under `helm/` with values per environment. — N/A: rama no elegida (no hay cluster K8s ni lo provisiona C5).
- [ ] 2.3 **K8s-B:** create layout of separate config repo (structure, overlays). — N/A: rama pull/GitOps no elegida.
- [x] 2.4 Verify render produces deterministic output (same inputs → same artifact). — Test “es determinista: mismas entradas, mismos bytes” + serialización estable y test de integración con el template real.

### 3. Apply (per chosen branch)

- [x] 3.1 **ECS:** wire rendered task-def into `deploy.yml` consuming C2's digest; apply via `register-task-definition`. — `deploy-staging`: render con `IMAGE_URI=…@<digest de ecr-push>` → `register-task-definition --cli-input-json file://…`; se eliminó el JSON inline.
- [ ] 3.2 **K8s-A:** `helm upgrade --install --wait --rollback-on-failure` (Helm 4; no `--atomic`; `--wait` watcher/legacy). — N/A (rama no elegida).
- [x] 3.3 **K8s-B:** gated digest commit to config repo (attestation gate before commit). — N/A (rama no elegida). Queda como nota "Deferred" en la delta spec; si se migra a K8s, un change nuevo añade el requisito.

### 4. Rollback (per chosen branch)

- [x] 4.1 **ECS:** re-assert circuit breaker (`deploymentCircuitBreaker={enable:true,rollback:true}`) per stage-6 §6. — `update-service --deployment-configuration deploymentCircuitBreaker={enable=true,rollback=true}` se mantiene en staging y producción; el módulo Terraform de C5 también lo fija.
- [ ] 4.2 **K8s-A:** Helm `--rollback-on-failure` (automatic on failure). — N/A (rama no elegida).
- [ ] 4.3 **K8s-B:** `git revert` / ArgoCD sync-failure policy. — N/A (rama no elegida).
- [x] 4.4 Document rollback per branch in `docs/ci-cd/stage-6-deploy-staging-adjusted.md`. — Tabla de rollback en `docs/ci-cd/stage-6-manifest-render.md` §5 y puntero en la §7 del runbook; §6 actualizado (C5 ya fija el circuit breaker).

### 5. Gate (all branches)

- [x] 5.1 Add `gh attestation verify` step before apply (and before config-repo commit for B), fail-closed. — Step `Verify build attestation before apply (staging)` en `deploy-staging`, antes del render/registro; usa `image` + `indexDigest` de `transfer-gate` (nuevo output) y falla el job si no verifica.
- [ ] 5.2 Policy Controller (Kyverno/OPA) as K8s-only backup (in-cluster). — N/A (K8s no elegido).
- [ ] 5.3 Verify gate blocks unverified/mismatched digest (negative test). — Parcial: el render rechaza tags/digests inválidos y variables ausentes (tests negativos), pero la negativa de `gh attestation verify` exige una imagen/attestation reales en GHCR → se cierra en el primer run real con AWS.

### 6. Delta spec & verification

- [x] 6.1 Create `specs/manifest-render-apply/spec.md` with ADDED requirements (gate-before-apply, rollback-on-failure, B gate-before-commit). — 3 requisitos con escenarios: render determinista y fail-closed (imagen por digest, sin secretos inline), gate de atestación antes del apply y rollback automático por circuit breaker. Las ramas K8s quedan en una sección "Deferred", no como requisitos.
- [x] 6.2 Run `openspec validate cd-stage6-manifest-render --strict` and confirm no errors. — `Change 'cd-stage6-manifest-render' is valid`.
- [ ] 6.3 End-to-end `deploy.yml` run green (chosen branch). — Bloqueada: `deploy.yml` está `disabled_manually` y no hay AWS/ECR/ECS/attestations reales. Verificado en repo: 14 tests del render, `actionlint` 0 y wiring del step.
- [x] 6.4 Update `docs/ci-cd/stage-6-deploy-staging-adjusted.md` with chosen approach. — Nueva subsección “Manifest renderizado y gate pre-apply” en §7 + referencia en §10.
