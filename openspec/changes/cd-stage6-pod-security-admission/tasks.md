# Change: cd-stage6-pod-security-admission

## Tasks

### 1. Decision gate

- [ ] 1.1 Decision gate: ¿hay cluster K8s? Si no → S4 se reemplaza por controles equivalentes (ECS task def hardening) y se archiva como no-op.
- [ ] 1.2 Si K8s: verificar versión del cluster (≥1.25 para PSA GA).
- [ ] 1.3 Verificar C1 (pipeline-activation) y S1 (security-iac-plan-scan) existen.
- [ ] 1.4 Documentar decisiones en `docs/ci-cd/stage-6-psa.md`.

### 2. PSA (si K8s)

- [ ] 2.1 Etiquetar namespaces de apps con `pod-security.kubernetes.io/enforce: baseline`, `audit: restricted`, `warn: restricted`.
- [ ] 2.2 Documentar namespaces exentos (kube-system, monitoring, logging) con rationale (system components require privileged access).
- [ ] 2.3 Enumerar y verificar que TODOS los namespaces de apps están etiquetados (fail if any app namespace is unlabeled).
- [ ] 2.4 Verificar que PSA está activo (prueba con pod privilegiado → debe rechazarse).
- [ ] 2.5 Habilitar audit logging de eventos PSA (backend: kube-apiserver audit policy; destination: CloudWatch Logs / Loki; retention: 90d).
- [ ] 2.6 Verificar PSA-active via kube-apiserver feature gate `PodSecurity` (enabled by default since 1.25).

### 3. Aggregator relationship (documented, not wired)

- [ ] 3.1 Document: PSA is a cluster-only admission control; NOT in `stage6-security-complete` (like kube-bench). Rationale: PSA is enforced at admission time (not at deploy time); the deploy gate is the Policy Controller (S5).

### 4. No-K8s replacement (if no cluster)

- [ ] 4.1 Assign owner: C5 `cd-stage6-iac-terraform` (or new change) for ECS task def hardening.
- [ ] 4.2 Control mapping table in `docs/ci-cd/stage-6-psa.md`: PSA control → ECS task def setting (runAsNonRoot, readOnlyRootFilesystem, capabilities drop, seccomp).

### 5. Documentación

- [ ] 5.1 Crear `docs/ci-cd/stage-6-psa.md` con niveles, modos, etiquetas, excepciones, control mapping, audit logging.
- [ ] 5.2 Actualizar `docs/ci-cd/stage-6-deploy-staging-adjusted.md` con PSA section.

### 6. Verificación

- [ ] 6.1 Run `openspec validate cd-stage6-pod-security-admission --strict` and confirm no errors.
- [ ] 6.2 Verificar que pod privilegiado es rechazado en namespace de app (prueba negativa): `kubectl apply -f privileged-pod.yaml -n <app-ns>` → expect rejection.
- [ ] 6.3 Verificar que pod non-privileged es admitido (prueba positiva): `kubectl apply -f compliant-pod.yaml -n <app-ns>` → expect success.
