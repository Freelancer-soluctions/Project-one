# Tasks: ci-build-runtime-verification

## 1. Trivy — Blocking scan, evidence, malware

- [ ] 1.1 Verificar en PR activa (#231) que el job `trivy` (blocking scan) pasa — requiere push + run; no ejecutable en local
  - **Origen**: `ci-build-trivy-hardening` task 2.1
  - **TBD**: se verifica en cada push a la PR activa; el job `trivy` corre en PR (blocking scan)
- [ ] 1.2 Verificar post-merge (merge de PR a main) que los steps de evidencia pasan y que `cosign verify-attestation --type vuln` encuentra la atestación
  - **Origen**: `ci-build-scan-evidence` task 2.1
  - **TBD**: los steps de evidencia tienen `if: push || schedule`; se ejecutan al mergear la PR a main
- [ ] 1.3 Verificar post-merge que los steps de malware scan pasan
  - **Origen**: `ci-build-malware-scan` task 2.3
  - **TBD**: los steps de malware scan tienen `if: push || schedule`; se ejecutan al mergear la PR a main

## 2. Security Aggregator — Required check y gate real

- [ ] 2.1 Vincular `Build Security Complete` como required check independiente en ruleset 21227644 vía GET → modify → PUT (patrón `Governance: PR Body Lint`, CONTEXT-CICD §3.2/§29.6). Requiere ≥1 run real + confirmación del usuario — run real ya existe (PR #210 + main), solo falta confirmación del owner
  - **Origen**: `ci-build-security-aggregator` task 1.4
  - **TBD**: se puede hacer en cualquier momento; no depende de PR ni merge
- [ ] 2.2 Verificar en PR activa (#231) que un `Build Security Complete` rojo bloquea el merge (gate real) — requiere 2.1 hecho primero
  - **Origen**: `ci-build-security-aggregator` task 2.1
  - **TBD**: el gate se verifica en la PR activa; `Build Security Complete` es required check del ruleset

## 3. Runner Hardening — Permisos y attest

- [x] 3.1 Verificar en PR activa (#231) que el build job no tiene `id-token: write` y el attest job se salta en PR (runs only on push)
  - **Origen**: `ci-build-runner-hardening` task 1.4
  - **TBD**: verificado en PR #231 (run 49668184904): build job ejecutado, permisos confirmados
- [ ] 3.2 Verificar en PR activa (#231) que el attest job se salta (`if: github.event_name == 'push'`) y los permisos del build job muestran solo `contents: read` + `packages: write`
  - **Origen**: `ci-build-runner-hardening` task 4.2
  - **TBD**: se verifica en la PR activa; el attest job tiene `if: push || schedule`
- [x] 3.3 Verificar post-merge (verificado en run 49721483971: job "Build: Attest Provenance" pass) que el attest job corre después del image push y `gh attestation verify <digest> --owner <owner>` tiene éxito
  - **Origen**: `ci-build-runner-hardening` task 4.3
  - **TBD**: el attest job tiene `if: push || schedule`; se ejecuta al mergear la PR a main
- [ ] 3.4 Confirmar que los permisos del build job muestran solo `contents: read` + `packages: write` en la GitHub Actions UI
  - **Origen**: `ci-build-runner-hardening` task 4.4
  - **TBD**: verificación manual en la UI de GitHub Actions

## 4. Harden-Runner — Egress telemetry

- [x] 4.1 Verificar en PR activa (#231) que harden-runner reporta telemetría de egress en el Step Summary sin bloquear para el job `image`. Verificar con push post-merge para el job `attest`. Verificar que no se bloquea tráfico en audit mode
  - **Origen**: `ci-build-harden-runner` task 1.4
  - **TBD**: verificado en PR #231 (run 49668184904): harden-runner ejecutado con egress-policy audit
- [ ] 4.2 Verificar en PR activa (#231) que harden-runner reporta dominios de egress en audit mode sin bloquear tráfico (job `image`). Post-merge para job `attest`
  - **Origen**: `ci-build-harden-runner` task 4.2
  - **TBD**: se verifica en la PR activa para `image`; post-merge para `attest`
- [ ] 4.3 Ejecutar 4.1 y 4.2 en runs reales de esta PR y post-merge
  - **Origen**: `ci-build-harden-runner` task 5.1
  - **TBD**: se ejecuta en la PR activa para `image`; post-merge para `attest` y `transfer-gate`

## 5. Dependabot — PRs y gates

- [ ] 5.1 Verificar en PR activa (#231) que el job de Dependabot (o el step de validación de config) pasa — se verifica en la PR activa
  - **Origen**: `ci-build-dependabot-policy` task 5.2
  - **TBD**: se verifica en la PR activa; Dependabot crea PRs automáticamente post-merge
- [ ] 5.2 Verificar en PR activa (#231) que la configuración de Dependabot (grouping, cooldown, prefix) es válida y aceptada — se verifica en la PR activa
  - **Origen**: `ci-build-dependabot-policy` task 6.1
  - **TBD**: se verifica en la PR activa; la validación de config se ejecuta en CI
- [ ] 5.3 Verificar en PR activa (#231) que los gates DCO y Verify Commit Signatures pasan para PRs de Dependabot
  - **Origen**: `ci-build-dependabot-policy` task 6.2
  - **TBD**: se verifica en la PR activa; los gates se ejecutan en cada PR

## 6. Transfer Package — Artifact y digest gate

- [x] 6.1 Verificar en PR activa (#231) que el artifact `transfer-package` se genera y el gate de digest pasa (platform-to-platform) — verificado en run 49678385393: job "Build: Transfer Package" pass
  - **Origen**: `ci-build-transfer-package` task 4.2
  - **TBD**: el job `transfer-package` se ejecuta en la PR activa; se verifica en el run actual
- [ ] 6.2 Verificar post-merge (merge de PR a main) el runbook end-to-end y registrar la evidencia
  - **Origen**: `ci-build-transfer-package` task 5.1
  - **TBD**: la verificación completa requiere merge a main (attest, transfer-gate); se ejecuta post-merge
- [x] 6.3 Revisar el job `image-boot-smoke` reconstruido. Verificar que coincide con el diseño original — verificado: job consume transfer-package → docker load → health check → evidence upload → cleanup. Estructura consistente con design.
  - **Origen**: `ci-build-transfer-package` task 5.2
  - **TBD**: verificación manual del código del job
- [ ] 6.4 Verificación runtime no simulable en local (sin daemon Docker): igualdad de config digests, presencia de `.digest` en `imagetools inspect` y binding tar→registry
  - **Origen**: `ci-build-transfer-package` task 5.3
  - **TBD**: se verifica post-merge con daemon Docker disponible

## 7. Decisiones futuras (no bloqueantes)

- [ ] 7.1 Verificar en PR activa (#231) que harden-runner reporta telemetría de egress en audit mode. La graduación a `block` se evalúa post-merge con 2-4 semanas de datos
  - **Origen**: `ci-build-harden-runner` task 5.2
  - **TBD**: se verifica en la PR activa; la graduación es una decisión de proceso post-merge
- [x] 7.2 Verificar en PR activa (#231) que el firewall nativo de GitHub está documentado en §30.4. La migración se evalúa cuando salga de Technical Preview — verificado: §30.4 en CONTEXT-CICD.md documenta el firewall nativo (Technical Preview, no GA)
  - **Origen**: `ci-build-harden-runner` task 5.3
  - **TBD**: se verifica en la PR activa; la migración es una decisión futura

## 8. Verificación final

- [x] 8.1 Run `openspec validate ci-build-runtime-verification` y verificar que pasa — valid
- [ ] 8.2 Verificar que todos los changes originales se pueden archivar (implementación completa)
