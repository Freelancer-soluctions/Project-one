# Change: cd-stage6-cluster-posture-kube-bench

## Tasks

### 1. Decision gate

- [ ] 1.1 Decision gate: ¿hay cluster K8s? Si no → S3 se reemplaza por controles equivalentes (AWS Config rules) y se archiva como no-op.
- [ ] 1.2 Si K8s: determinar cluster provider (AKS/EKS/GKE/self-managed) y versión, luego seleccionar perfil matching (aks-1.7/1.8, eks-1.7, gke-1.7, o generic).
- [ ] 1.3 Si no hay cluster: documentar owner de AWS Config rules (C5 o nuevo change) con mapping kube-bench checks → Config rules.
- [ ] 1.4 Documentar perfil elegido y justificación en `docs/ci-cd/stage-6-kube-bench.md`.

### 2. kube-bench nocturno (si K8s)

- [ ] 2.0 Provision least-privilege cluster read credentials (OIDC or secret) for the nightly workflow.
- [ ] 2.1 Crear `.github/workflows/kube-bench.yml` (scheduled, nocturno) con kube-bench (perfil elegido). Pin kube-bench image by digest.
- [ ] 2.2 Configurar salida SARIF/JSON + artifact upload (90d retention). Decidir SARIF-to-Code-Scanning (yes/no).
- [ ] 2.3 Verificar que el workflow corre en `main` branch.
- [ ] 2.4 Cablear alerta si ≥1 check FAIL de nivel master (canal: GitHub issue con label + optional Slack webhook; payload: check IDs, node, remediation hint).
- [ ] 2.5 Documentar keepalive (60-day scheduled workflow deactivation in public repos) — recommend private repo or keepalive workflow.
- [ ] 2.6 Decidir trigger: nightly-only vs also-on-change (IaC cluster/nodos). Document decision.

### 3. Result parsing module

- [ ] 3.1 Crear `scripts/ci/kube-bench-result.mjs` (+ tests) que parsea resultados, clasifica master-level FAILs, exits non-zero on alert.
- [ ] 3.2 Crear exception/allowlist baseline for permanently-N/A managed control-plane checks (recorded in `security/SLA.md` or `security/exceptions.yml`).
- [ ] 3.3 Document triage procedure for accepted exceptions.

### 4. Documentación

- [ ] 4.1 Crear `docs/ci-cd/stage-6-kube-bench.md` con perfil, baseline CIS, brecha de control plane, alertas.
- [ ] 4.2 Documentar brecha de control plane gestionado en `security/SLA.md` (excepción formal).
- [ ] 4.3 Actualizar `docs/ci-cd/stage-6-deploy-staging-adjusted.md` con cluster posture section.
- [ ] 4.4 Documentar aggregator relationship: kube-bench is nightly-only, intentionally NOT in `stage6-security-complete` (rationale: posture check, not deploy gate).
- [ ] 4.5 Document Non-Goal: Trivy k8s `--compliance` is experimental, not used as gate.

### 5. Verificación

- [ ] 5.1 Run `openspec validate cd-stage6-cluster-posture-kube-bench --strict` and confirm no errors.
- [ ] 5.2 Verificar que kube-bench corre en nocturno y captura evidencia.
- [ ] 5.3 Verificar que la alerta se dispara en FAIL master (negative test).
