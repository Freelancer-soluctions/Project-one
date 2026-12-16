# Change: cd-stage6-admission-policy

## Why

Stage 6 SECURITY requires an admission policy (Policy Controller) as the single definition of admission in the cluster. The Policy Controller enforces that only images with attestation (provenance + SBOM) can be deployed. The current codebase has no admission policy. Without it, any image (including unverified) can be deployed to the cluster.

## What Changes

- Policy Controller (chart de GitHub) sobre K8s ≥1.27, Helm v3.
- Namespace con label `policy.sigstore.dev/include: "true"`.
- Prerrequisitos: push-to-registry de Stage 5 (imagen publicada por digest), provenance/SBOM attested.
- **ClusterImagePolicy** with `mode: enforce`, requiring cosign attestation and pinning issuer/identity to the Stage 5 signer workflow (`Freelancer-soluciones/Project-one/.github/workflows/<attest>.yml`).
- **Enforce-mode configuration**: Helm values versioned in repo with `mode: enforce`, `no-match-policy: deny`, `failurePolicy: Fail` (fail-closed default). Chart version pinned with compatibility check against cluster version.
- **Aggregator wiring (solo si hubiera K8s)**: append `admission-policy-verify` to `stage6-security-complete` `needs` (S1 owns creation) and verify gate blocks deploy on policy failure. Con el cierre no-op no se añade: el agregador sigue con `needs: [iac-plan-scan-verify]`.
- Prueba negativa: imagen sin attestation → debe rechazarse.
- Confirmar que no esté en `mode: warn` ni en `no-match-policy: allow` (debe ser enforce).
- Verificar attestation signer identity matches Stage 5 workflow.
- `skip_specs: true` — operational change, no behavioral spec change.

## Non-Goals (scope boundary)

- No kube-bench (→ S3 `cd-stage6-cluster-posture-kube-bench`).
- No PSA (→ S4 `cd-stage6-pod-security-admission`).
- No IaC plan scan (→ S1 `cd-stage6-security-iac-plan-scan`).
- No drift detection (→ S2 `cd-stage6-drift-detection`).

## Impact

- Affected specs: none (operational change)
- Affected code: `docs/ci-cd/stage-6-kubernetes-controls-n-a.md` (registro de la decisión N/A + tabla de equivalentes ECS; sustituye al previsto `docs/ci-cd/stage-6-admission-policy.md`) y `security/SLA.md` §6 (brechas aceptadas de plataforma)
- Esfuerzo: **M** (si K8s) / **N/A** (si ECS)
- Bloqueante para: ninguno (S5 es el último en el orden de implementación)

## Dependencies

- Cluster K8s (no existe actualmente — decision gate, resuelta: no hay).
- C1 (`cd-stage6-pipeline-activation`) — workflow enabled + OIDC.
- Stage 5 (push-to-registry + attestations) — must be green.
- S4 (`cd-stage6-pod-security-admission`) — PSA como baseline.

## Risks

- Dependencia de Stage 5 verde (attestation).
- Latencia de admisión (policy evaluation) — SLO: p99 < 500ms.
- Compatibilidad de versiones chart/K8s.
- Si no hay K8s, S5 se reemplaza por controles equivalentes (ECS task def hardening, AWS Config rules).
- Rekor/Fulcio outage could block all admissions (rollback: emergency uninstall / temporary warn mode).

## Decisions

- **Chart/version:** Policy Controller de GitHub (chart de políticas de GitHub). Chart version pinned with compatibility check against cluster version.
- **Modo:** enforce (no warn, no no-match-policy: allow). Fail-closed default: `no-match-policy: deny`, `failurePolicy: Fail`.
- **Prerrequisitos:** push-to-registry de Stage 5, Helm v3, namespace con policy.sigstore.dev/include: "true"; K8s ≥1.27 viene del chart de políticas de GitHub, no de la doc de Sigstore.
- **Latency SLO:** p99 admission latency < 500ms (measured during verification).
- **Rollback:** emergency uninstall / temporary warn mode; Rekor/Fulcio outage behavior documented.

## Outcome (2026-12-13)

Cerrado como **no-op justificado**: no hay cluster Kubernetes. El runtime es ECS
Fargate. No se crean Helm values, `ClusterImagePolicy`, namespace con
`policy.sigstore.dev/include` ni job `admission-policy-verify`, y el agregador
`stage6-security-complete` no cambia. La admisión real hoy es:
`gh attestation verify` antes de mutar ECS + digest inmutable + re-verificación
post-deploy. Decisión y equivalentes en
`docs/ci-cd/stage-6-kubernetes-controls-n-a.md`; brecha en `security/SLA.md` §6.
ADR-1 de `design.md` registra el cierre.

## Blocking from day 1

- Sí (si K8s). Policy Controller en modo enforce.
- Prueba negativa: imagen sin attestation → rechazada.
- Prueba positiva: imagen con attestation → admitida.
- Si no hay K8s, S5 se reemplaza por controles equivalentes.
