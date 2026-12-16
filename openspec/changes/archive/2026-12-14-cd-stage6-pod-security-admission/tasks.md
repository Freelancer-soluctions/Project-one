# Change: cd-stage6-pod-security-admission

## Tasks

### 1. Decision gate

- [x] 1.1 Decision gate: ¿hay cluster K8s? Si no → S4 se reemplaza por controles equivalentes (ECS task def hardening) y se archiva como no-op. → **NO hay K8s**: runtime ECS Fargate. Equivalente: task definition sin privilegios + usuario no root en imagen + secretos por ARN. Decisión en `docs/ci-cd/stage-6-kubernetes-controls-n-a.md`.

### 2..6. Implementación condicional (solo si hubiera K8s)

- [ ] 2.1+ Labels de namespace (`enforce: baseline`, `audit/warn: restricted`), detección de namespaces sin label, auditoría PSA, exenciones, prueba con pod privilegiado. → **N/A por decisión 1.1**: no hay namespaces ni pods; el hardening real vive en la task definition de ECS y en la imagen.

### Evidencia

- No hay manifiestos de namespace/pod en el repo; el deploy es ECS (`deploy/ecs/task-definition.staging.template.json`).
- `security/SLA.md` y `docs/ci-cd/stage-6-kubernetes-controls-n-a.md` documentan la reapertura si se adopta EKS.
