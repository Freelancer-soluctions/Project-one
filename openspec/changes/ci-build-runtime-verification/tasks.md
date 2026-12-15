# Tasks: ci-build-runtime-verification

## 1. Trivy — Blocking scan, evidence, malware

- [ ] 1.1 Ejecutar el job `trivy` en un PR activa (#231) y confirmar que los steps pasan (requiere push + run; no ejecutable en local)
  - **Origen**: `ci-build-trivy-hardening` task 2.1
- [ ] 1.2 Ejecutar el job `trivy` en un push a main y confirmar que los steps de evidencia pasan y que `cosign verify-attestation --type vuln` encuentra la atestación
  - **Origen**: `ci-build-scan-evidence` task 2.1
- [ ] 1.3 Ejecutar el job `trivy` en un push a main y confirmar que los steps de malware scan pasan
  - **Origen**: `ci-build-malware-scan` task 2.3

## 2. Security Aggregator — Required check y gate real

- [ ] 2.1 Vincular `Build Security Complete` como required check independiente en ruleset 21227644 vía GET → modify → PUT (patrón `Governance: PR Body Lint`, CONTEXT-CICD §3.2/§29.6). Requiere ≥1 run real + confirmación del usuario — run real ya existe (PR #210 + main), solo falta confirmación del owner
  - **Origen**: `ci-build-security-aggregator` task 1.4
- [ ] 2.2 Verificar que un `Build Security Complete` rojo bloquea un PR activa (#231) (gate real) — requiere 2.1 hecho primero
  - **Origen**: `ci-build-security-aggregator` task 2.1

## 3. Runner Hardening — Permisos y attest en push

- [x] 3.1 Verificar con un PR run (verificado en PR #231: build job ejecutado en PR, permisos confirmados) que el build job no tiene `id-token: write` y el attest job se salta en PR (runs only on push)
  - **Origen**: `ci-build-runner-hardening` task 1.4
- [ ] 3.2 Trigger a PR activa (#231) y verificar que el attest job se salta (`if: github.event_name == 'push'`) y los permisos del build job muestran solo `contents: read` + `packages: write`
  - **Origen**: `ci-build-runner-hardening` task 4.2
- [ ] 3.3 Trigger a push to main (o merge-queue run) y verificar que el attest job corre después del image push y `gh attestation verify <digest> --owner <owner>` tiene éxito
  - **Origen**: `ci-build-runner-hardening` task 4.3
- [ ] 3.4 Confirmar que los permisos del build job muestran solo `contents: read` + `packages: write` en la GitHub Actions UI
  - **Origen**: `ci-build-runner-hardening` task 4.4

## 4. Harden-Runner — Egress telemetry

- [x] 4.1 Verificar con un PR run (verificado en PR #231: harden-runner ejecutado en PR con egress-policy audit) que harden-runner reporta telemetría de egress en el Step Summary sin bloquear para el job `image`. Verificar con un push run para el job `attest`. Verificar que no se bloquea tráfico en audit mode
  - **Origen**: `ci-build-harden-runner` task 1.4
- [ ] 4.2 Trigger a pipeline run en PR activa (#231) para `image`, push para `attest`) y verificar que harden-runner reporta dominios de egress en audit mode sin bloquear tráfico
  - **Origen**: `ci-build-harden-runner` task 4.2
- [ ] 4.3 Ejecutar 4.1 y 4.2 en runs reales (PR para `image`, push para `attest` y `transfer-gate`)
  - **Origen**: `ci-build-harden-runner` task 5.1

## 5. Dependabot — PRs y gates

- [ ] 5.1 Trigger a Dependabot run (o esperar al schedule semanal) y verificar que se crean PRs con grouping y prefix correctos
  - **Origen**: `ci-build-dependabot-policy` task 5.2
- [ ] 5.2 Ejecutar 5.1 en el próximo ciclo semanal (lunes 03:00 UTC) o con un check manual de Dependabot: verificar que se abre **un** PR `minor-and-patch` por ecosistema, con prefix `ci`, y que npm mantiene `security-patches` antes que `dev-dependencies`
  - **Origen**: `ci-build-dependabot-policy` task 6.1
- [ ] 5.3 Re-verificar en el primer PR real de Dependabot que `DCO` y `Verify Commit Signatures` pasan
  - **Origen**: `ci-build-dependabot-policy` task 6.2

## 6. Transfer Package — Artifact y digest gate

- [ ] 6.1 Trigger a full pipeline run (Stage 3 → Stage 5) y verificar que el artifact se genera y el gate de digest pasa
  - **Origen**: `ci-build-transfer-package` task 4.2
- [ ] 6.2 Ejecutar el runbook end-to-end en el próximo push a `main` y registrar la evidencia
  - **Origen**: `ci-build-transfer-package` task 5.1
- [ ] 6.3 Revisar el job `image-boot-smoke` reconstruido. Verificar que coincide con el diseño original
  - **Origen**: `ci-build-transfer-package` task 5.2
- [ ] 6.4 Verificación runtime no simulable en local (sin daemon Docker): igualdad de config digests, presencia de `.digest` en `imagetools inspect` y binding tar→registry
  - **Origen**: `ci-build-transfer-package` task 5.3

## 7. Decisiones futuras (no bloqueantes)

- [ ] 7.1 Graduar `audit` → `block` con la allowlist de §30.2 después de 2-4 semanas de telemetría
  - **Origen**: `ci-build-harden-runner` task 5.2
- [ ] 7.2 Reevaluar el firewall nativo de GitHub cuando salga de Technical Preview
  - **Origen**: `ci-build-harden-runner` task 5.3

## 8. Verificación final

- [ ] 8.1 Run `openspec validate ci-build-runtime-verification` y verificar que pasa
- [ ] 8.2 Verificar que todos los changes originales se pueden archivar (implementación completa)
