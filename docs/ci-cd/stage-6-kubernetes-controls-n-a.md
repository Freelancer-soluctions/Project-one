# Stage 6 — Controles Kubernetes: decisión N/A (S3, S4, S5)

> Changes: `cd-stage6-cluster-posture-kube-bench` (S3),
> `cd-stage6-pod-security-admission` (S4), `cd-stage6-admission-policy` (S5).
> Puerta de decisión de sus `tasks.md` §1.

## Decisión

**El proyecto NO tiene cluster Kubernetes.** El runtime desplegado es **ECS
Fargate** (`deploy/ecs/`, `.github/workflows/deploy.yml`: `aws ecs
register-task-definition` / `update-service`). No hay manifiestos de pod,
namespaces, PSP/PSA ni Policy Controller. Por tanto:

- **S3 (kube-bench)**: N/A — no hay nodos ni kubelet que auditar con el CIS
  Kubernetes Benchmark.
- **S4 (Pod Security Admission)**: N/A — no hay namespaces ni pods.
- **S5 (admission policy / Policy Controller)**: N/A — no hay API server de
  Kubernetes que admita pods.

Los tres changes se cierran como **no-op justificado**, sin jobs ni workflows
nuevos. Esto evita mantener controles teóricos que nunca se ejecutarían.

## Controles equivalentes en ECS (dónde vive la seguridad real)

| Control K8s                           | Equivalente ECS implementado / previsto                                                                                                                                                                                                                                          |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| kube-bench CIS nodes                  | Escaneo de imagen (Trivy, Stage 4) + hardening de imagen (`container-hardening`) + patch del AMI gestionado por Fargate                                                                                                                                                          |
| Pod Security Admission                | Task definition sin privilegios (Fargate no admite `privileged`), usuario no root en la imagen (`USER app`, UID 1001), secretos solo por `secrets[]` (ARN)                                                                                                                       |
| Admission controller                  | `gh attestation verify` en `transfer-gate` y otra vez en `deploy-staging` antes de render/registrar la task definition; digest inmutable (`cd-stage6-deploy-by-digest`) re-verificado post-deploy. Ojo: `stage6-security-complete` hoy solo agrega el scan IaC, no la atestación |
| Cluster posture continuo              | AWS Config rules + Security Hub (Stage 10), no Stage 6                                                                                                                                                                                                                           |
| Policy Controller (firma de imágenes) | Atestación verificada antes de desplegar (Stage 5 + gate de digest)                                                                                                                                                                                                              |

## Estado real del hardening ECS (verificado 2026-12-13)

Presente hoy:

- `apps/server/Dockerfile`: `USER app` (UID/GID 1001), `dumb-init`, digest fijo
  de la imagen base, `HEALTHCHECK`.
- `deploy/ecs/task-definition.staging.template.json`: sin `privileged` (Fargate
  lo rechaza), secretos solo por `secrets[]` con ARN, tags y logs a CloudWatch.
- Admisión de imagen: `gh attestation verify` en `transfer-gate` y de nuevo en
  `deploy-staging` antes de `render-task-definition` y `register-task-definition`
  (fail-closed: `set -euo pipefail`, sin bypass). Después del deploy,
  `scripts/ci/deploy-digest-verify.mjs` compara digest ECR, task definition,
  servicio y tasks en ejecución.

Pendiente (no lo cubre ningún gate todavía):

- `readonlyRootFilesystem: true` en la task definition. Los uploads usan
  `multer.memoryStorage()` (sin disco), pero Node y Prisma todavía necesitan
  `/tmp` escribible: montar un volumen `tmpfs` en `/tmp` antes de activarlo.
- `linuxParameters.capabilities.drop: ["ALL"]` y `initProcessEnabled: true`.
- Perfil seccomp explícito.

Dueño propuesto: C5 (`cd-stage6-iac-terraform`) o un change nuevo. Estos tres
puntos son el equivalente real de `restricted`; sin ellos, el nivel alcanzado
es "baseline" por plataforma, no `restricted`.

## Reapertura

Si el proyecto adopta EKS en el futuro:

1. S3 vuelve con perfil por proveedor (EKS 1.30+/CIS 1.12), solo nodos worker,
   control plane gestionado como excepción en `security/SLA.md`.
2. S4 aplica labels por namespace (`enforce: baseline`, `audit/warn:
restricted`) y enumera namespaces sin label.
3. S5 monta Policy Controller con `mode: enforce`, `failurePolicy: Fail` y la
   identidad del firmante de Stage 5.

Hasta entonces, los tres changes quedan archivados como no-op y cualquier PR
que los reactive debe actualizar este documento primero.
