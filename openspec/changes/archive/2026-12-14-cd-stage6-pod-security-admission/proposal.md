# Change: cd-stage6-pod-security-admission

## Why

Stage 6 SECURITY requires Pod Security Admission (PSA) — the native Kubernetes admission controller (GA since 1.25) that enforces security standards via namespace labels. The current codebase has no PSA configuration. Without PSA, any pod (including privileged) can be deployed, creating a security gap. PSA is the native baseline admission control; the Policy Controller (S5) complements it with custom rules.

## What Changes

- Etiquetar namespaces con niveles por modo: `pod-security.kubernetes.io/enforce: baseline`, `audit: restricted`, `warn: restricted` (ejemplo de la doc oficial de Kubernetes).
- Confirmar que PSA está activo en el cluster (prueba con pod privilegiado → debe rechazarse).
- Sin etiquetas → de facto `privileged` (brecha). Detectar y enumerar namespaces sin etiqueta (fail if any app namespace is unlabeled).
- Documentar namespaces exentos (kube-system, monitoring, logging) con rationale.
- Modos: `enforce` (rechaza), `audit` (anota en audit log), `warn` (avisa al usuario).
- Niveles: `privileged`, `baseline`, `restricted`.
- Audit logging: backend/destination/retention + PSA-active verification.
- `skip_specs: true` — operational change, no behavioral spec change.

## Non-Goals (scope boundary)

- No admission policy custom (→ S5 `cd-stage6-admission-policy`).
- No cluster posture (→ S3 `cd-stage6-cluster-posture-kube-bench`).
- No IaC plan scan (→ S1 `cd-stage6-security-iac-plan-scan`).
- No drift detection (→ S2 `cd-stage6-drift-detection`).

## Impact

- Affected specs: none (operational change)
- Affected code: `docs/ci-cd/stage-6-kubernetes-controls-n-a.md` (registro de la decisión N/A + tabla de equivalentes ECS; sustituye al previsto `docs/ci-cd/stage-6-psa.md`), `security/SLA.md` §6 (brechas aceptadas de plataforma)
- Esfuerzo: **S** (si K8s) / **N/A** (si ECS)
- Bloqueante para: S5 (admission policy complementa PSA)

## Dependencies

- Cluster K8s (no existe actualmente — decision gate).
- C1 (`cd-stage6-pipeline-activation`) — workflow enabled + OIDC.
- S1 (`cd-stage6-security-iac-plan-scan`) — conditional (S4 is not wired to the aggregator; PSA is cluster-only admission control, not a deploy gate).
- Independence from S3 (`cd-stage6-cluster-posture-kube-bench`) — S3 is nightly-only and independent.

## Risks

- Romper workloads legacy (pods privilegiados).
- Necesidad de migrar pods privilegiados a non-privileged.
- Excepciones para system namespaces.
- Si no hay K8s, S4 se reemplaza por controles equivalentes (ECS task def hardening).

## Decisions

- **Level/mode selection:** `enforce: baseline` (phased hardening: enforce minimum, audit/warn stricter). Rationale: restricted enforcement on day 1 could break deploys if containers are not compliant. Criteria for promoting to `restricted`: all app containers pass `restricted` level checks (runAsNonRoot, readOnlyRootFilesystem, capabilities drop, seccomp). Owner: platform team.
- **Aggregator relationship:** Cluster-only admission control; NOT in `stage6-security-complete` (like kube-bench). PSA is a baseline admission control, not a deploy gate. Rationale: PSA is enforced at admission time (not at deploy time); the deploy gate is the Policy Controller (S5).
- **No-K8s replacement:** ECS task def hardening (runAsNonRoot, readOnlyRootFilesystem, capabilities drop, seccomp) — owner: C5 `cd-stage6-iac-terraform` (or new change). Control mapping table in `docs/ci-cd/stage-6-kubernetes-controls-n-a.md` (el previsto `stage-6-psa.md` no se creó porque no hay clúster).
- **Audit logging:** backend = Kubernetes audit log (kube-apiserver audit policy); destination = CloudWatch Logs (AWS) or Loki (self-managed); retention = 90 days (consistent with S2). PSA-active verification: check kube-apiserver feature gate `PodSecurity` (enabled by default since 1.25).

## Outcome (2026-12-13)

Cerrado como **no-op justificado**: no hay cluster Kubernetes. El runtime es ECS
Fargate. No se crean manifiestos de namespace, jobs ni gates. La decisión y los
controles equivalentes están en
`docs/ci-cd/stage-6-kubernetes-controls-n-a.md`, y la brecha de plataforma en
`security/SLA.md` §6. ADR-1 de `design.md` registra el cierre.

## Blocking from day 1

- Sí (si K8s). Namespaces de apps etiquetados con al menos `enforce: baseline`.
- Prueba negativa: pod privilegiado rechazado en namespace de app.
- Si no hay K8s, S4 se reemplaza por controles equivalentes (ECS task def hardening).
