# Change: cd-stage6-cluster-posture-kube-bench

## Why

Stage 6 SECURITY requires cluster posture verification via kube-bench (CIS Kubernetes Benchmark). The current codebase has no cluster posture verification. kube-bench covers worker nodes (control plane managed is a documented gap). This change adds nightly kube-bench execution with the correct profile (aks-1.7/1.8, not legacy aks-1.0) and CIS v1.12.0 baseline.

## What Changes

- Job nocturno (cron) + disparo opcional ante cambios de IaC del cluster/nodos.
- Perfil: AKS/EKS/GKE/self-managed — cluster provider detection first, then profile selection (aks-1.7/1.8, eks-1.7, gke-1.7, or generic). Baseline CIS v1.12.0 (AKS 1.32+). Evitar `aks-1.0` (stale).
- Gestionado: solo cubre nodos worker; control plane gestionado → registrar como brecha aceptada en `security/SLA.md` (excepción formal).
- Salida: SARIF/JSON + artifact (90d retention) + SARIF-to-Code-Scanning (decision documented). No bloqueante en PR, bloqueante en nocturno si FAIL en master (configurable).
- Trivy k8s `--compliance` marcado EXPERIMENTAL → no usar como gate (Non-Goal).
- Least-privilege cluster read credentials (OIDC or secret) for the nightly workflow.
- Exception/allowlist baseline for permanently-N/A managed control-plane checks.
- Alert channel + payload specification (GitHub issue with label + optional Slack webhook).
- `skip_specs: true` — operational change, no behavioral spec change.

## Non-Goals (scope boundary)

- No cluster posture para ECS (→ controles equivalentes ECS/AWS si no hay K8s: AWS Config rules).
- No admission policy (→ S5 `cd-stage6-admission-policy`).
- No PSA (→ S4 `cd-stage6-pod-security-admission`).
- No drift detection (→ S2 `cd-stage6-drift-detection`).
- No IaC plan scan (→ S1 `cd-stage6-security-iac-plan-scan`).
- No Trivy k8s `--compliance` as gate (experimental in its doc).

## Impact

- Affected specs: none (operational change)
- Affected code: `.github/workflows/kube-bench.yml`, `scripts/ci/kube-bench-result.mjs`, `scripts/ci/kube-bench-result.test.mjs`, `docs/ci-cd/stage-6-kube-bench.md`, `security/SLA.md`
- Esfuerzo: **M** (si K8s) / **N/A** (si ECS)
- Bloqueante para: ninguno (S3 es independiente de S4/S5)

## Dependencies

- Cluster K8s (no existe actualmente — decision gate).
- C1 (`cd-stage6-pipeline-activation`) — workflow enabled + OIDC.
- S1 (`cd-stage6-security-iac-plan-scan`) — owns mode `stage6-security` and aggregator `stage6-security-complete`; S3 does not create them. S3 is nightly-only and intentionally NOT in the aggregator.

## Risks

- Falsos positivos en managed AKS.
- Ruido si no se filtra por perfil.
- Brecha de control plane gestionado (solo worker nodes).
- No-K8s replacement (AWS Config rules) has no owner if K8s is not available.

## Decisions

- **Cluster provider:** determine first (AKS/EKS/GKE/self-managed), then select matching kube-bench profile.
- **Perfil:** aks-1.7/1.8 (AKS), eks-1.7 (EKS), gke-1.7 (GKE), or generic (self-managed) — matching cluster version.
- **Severidad nocturna:** alerta en FAIL master (configurable a bloqueante).
- **Control plane:** registrar como brecha aceptada (documentado en `security/SLA.md`).
- **Aggregator relationship:** nightly-only, intentionally NOT in `stage6-security-complete` (kube-bench is a posture check, not a deploy gate).
- **Trivy k8s `--compliance`:** not used as gate (experimental).
- **No-K8s replacement:** AWS Config rules (owner: C5 or new change).

## Blocking from day 1

- Sí (si K8s). Job nocturno falla si ≥1 check FAIL de nivel master (bloquea el run programado; la alerta es la notificación separada).
- Condicionado a K8s: si no hay cluster, S3 se reemplaza por controles equivalentes (AWS Config rules).
