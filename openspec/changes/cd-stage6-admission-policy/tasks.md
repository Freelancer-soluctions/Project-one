# Change: cd-stage6-admission-policy

## Tasks

### 1. Decision gate

- [ ] 1.1 Decision gate: ¿hay cluster K8s? Si no → S5 se reemplaza por controles equivalentes (ECS task def hardening, AWS Config rules) y se archiva como no-op.
- [ ] 1.2 Si K8s: verificar K8s ≥1.27 y Helm v3 instalados.
- [ ] 1.3 Verificar que Stage 5 (push-to-registry + attestations) está verde.
- [ ] 1.4 Verificar C1 (`cd-stage6-pipeline-activation`) y S4 (`cd-stage6-pod-security-admission`) existen.
- [ ] 1.5 Chart version pin + compatibility check against cluster version.
- [ ] 1.6 Documentar decisiones en `docs/ci-cd/stage-6-admission-policy.md`.

### 2. Policy Controller (si K8s)

- [ ] 2.1 Instalar Policy Controller (chart de GitHub, version pinned) sobre K8s ≥1.27, Helm v3.
- [ ] 2.2 Configurar namespace con label `policy.sigstore.dev/include: "true"`.
- [ ] 2.3 Crear `ClusterImagePolicy` con `mode: enforce`, requiriendo cosign attestation y pinning issuer/identity al Stage 5 signer workflow (`Freelancer-soluciones/Project-one/.github/workflows/<attest>.yml`).
- [ ] 2.4 Configurar `mode: enforce` + `no-match-policy: deny` + `failurePolicy: Fail` en Helm values versionados (fail-closed default).
- [ ] 2.5 Verificar que no esté en `mode: warn` ni en `no-match-policy: allow` (debe ser enforce).
- [ ] 2.6 Versionar Helm values en el repo (IaC).

### 3. Pruebas

- [ ] 3.1 Prueba negativa: imagen sin attestation → debe rechazarse.
- [ ] 3.2 Prueba positiva: imagen con attestation → admitida.
- [ ] 3.3 Verificar latencia de admisión (p99 < 500ms, measured during verification).
- [ ] 3.4 Verificar attestation signer identity matches Stage 5 workflow.

### 4. Aggregator wiring (blocking from day 1)

- [ ] 4.1 Append `admission-policy-verify` to `stage6-security-complete` `needs` (S1 owns creation; S5 only appends).
- [ ] 4.2 Verify gate blocks deploy on policy failure.
- [ ] 4.3 Verify gate passes on policy success.

### 5. No-K8s replacement (if no cluster)

- [ ] 5.1 Assign owner: C5 `cd-stage6-iac-terraform` (or new change) for ECS task def hardening + AWS Config rules.
- [ ] 5.2 Control mapping table in `docs/ci-cd/stage-6-admission-policy.md`: admission policy control → ECS/AWS equivalent.

### 6. Rollback / failure-mode documentation

- [ ] 6.1 Document emergency uninstall procedure.
- [ ] 6.2 Document temporary warn mode (emergency only).
- [ ] 6.3 Document Rekor/Fulcio outage behavior (fail-closed vs fail-open).

### 7. Documentación

- [ ] 7.1 Crear `docs/ci-cd/stage-6-admission-policy.md` con prerrequisitos, configuración, pruebas, rollback.
- [ ] 7.2 Actualizar `docs/ci-cd/stage-6-deploy-staging-adjusted.md` con admission policy section.

### 8. Verificación

- [ ] 8.1 Run `openspec validate cd-stage6-admission-policy --strict` and confirm no errors.
- [ ] 8.2 Verificar Policy Controller en modo enforce.
- [ ] 8.3 Verificar prueba negativa (imagen sin attestation rechazada).
- [ ] 8.4 Verificar prueba positiva (imagen con attestation admitida).
