# Change: cd-stage6-cluster-posture-kube-bench

## Tasks

### 1. Decision gate

- [x] 1.1 Decision gate: ¿hay cluster K8s? Si no → S3 se reemplaza por controles equivalentes (AWS Config rules) y se archiva como no-op. → **NO hay K8s**: runtime ECS Fargate (`deploy/ecs`, `deploy.yml`). Decisión y equivalentes en `docs/ci-cd/stage-6-kubernetes-controls-n-a.md`. Change cerrado como no-op justificado.

### 2..9. Implementación condicional (solo si hubiera K8s)

- [ ] 2.1+ Perfil, cron, SARIF, OIDC de cluster, allowlist de control plane, alertas, SLA. → **N/A por decisión 1.1**: no se crean `kube-bench.yml` ni `scripts/ci/kube-bench-result.mjs`; no hay nodos que auditar.
- [ ] 9.x Verificación con cluster real. → **BLOQUEADO/N/A**: no existe cluster; la reapertura está documentada (perfil EKS, excepción de control plane, wiring nocturno).

### Evidencia

- `.github/workflows/deploy.yml` despliega ECS (`register-task-definition`, `update-service`); no hay manifiestos K8s en el repo.
- Controles de imagen/hardening ya existen en Stage 4 (`container-hardening`, Trivy).
- `docs/ci-cd/stage-6-kubernetes-controls-n-a.md` registra la decisión y los equivalentes.
