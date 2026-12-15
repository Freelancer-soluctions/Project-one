# Change: cd-stage6-admission-policy

## Tasks

### 1. Decision gate

- [x] 1.1 Decision gate: ¿hay cluster K8s? Si no → S5 se reemplaza por controles equivalentes (ECS task def hardening, AWS Config rules) y se archiva como no-op. → **NO hay K8s**: el gate equivalente ya existe y es bloqueante: atestación (`gh attestation verify`) + digest inmutable + `stage6-security-complete`. Decisión en `docs/ci-cd/stage-6-kubernetes-controls-n-a.md`.

### 2..7. Implementación condicional (solo si hubiera K8s)

- [ ] Policy Controller, `ClusterImagePolicy` con `mode: enforce`/`failurePolicy: Fail`, Helm values, prueba negativa con imagen sin atestación, wiring al agregador. → **N/A por decisión 1.1**: no hay API server de Kubernetes. La firma/atestación se verifica antes del deploy (Stage 5) y el digest se re-verifica post-deploy.

### Evidencia

- `.github/workflows/deploy.yml` valida `gh attestation verify` y el digest antes de actualizar el servicio.
- `docs/ci-cd/stage-6-kubernetes-controls-n-a.md` registra equivalentes y condición de reapertura.
