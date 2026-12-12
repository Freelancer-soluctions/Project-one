# Tasks

## 1. Implementación

- [x] 1.1 Añadir `id-token: write` a permissions del job `trivy` en `build.yml` y cambiar `packages: read` → `packages: write` (`cosign attest` publica en GHCR; design D5). No se añade `attestations: write`: no lo usa cosign
- [x] 1.2 Añadir step "Install cosign" (`sigstore/cosign-installer@881c63b…`, v4.1.4) con `cosign-release: v3.1.6` fijado
- [x] 1.3 Añadir step "Generate scan evidence (cosign-vuln)" en `build.yml` job `trivy`: `trivy image --format cosign-vuln --output trivy-vuln.json --scanners vuln --skip-db-update` sobre el digest (`$IMAGE_REF` por `env`), con guarda fail-closed `test -s` + `scanner.result` (design D7)
- [x] 1.4 Añadir step "Login to GHCR (attestation)" (`docker/login-action`, mismo pin del repo) + step "Attest scan evidence" (`cosign attest --yes --type vuln --predicate trivy-vuln.json "$IMAGE_REF"`), ambos con `if: github.event_name == 'push' && success()` (design D5/D6; `merge_group` no atesta: commit sintético eyectable)
- [x] 1.5 Ejecutar `actionlint` sobre `build.yml` y confirmar que pasa
- [x] 1.6 Actualizar `docs/CONTEXT-CICD.md` §29.1 (ref de líneas del job: `build.yml:362-538`) y §29.4 (evidencia implementada, formato real de `cosign-vuln`, requisitos de cosign v3 + GHCR, receta de `cosign verify-attestation`)

## 2. Verificación

- [x] 2.1 Ejecutar el job `trivy` en un push a main (merge de PR) y confirmar que los steps de evidencia pasan y que `cosign verify-attestation --type vuln` encuentra la atestación (requiere push + run; no ejecutable en local) (deferred to ci-build-runtime-verification task 1.2)
- [x] 2.2 Ejecutar `openspec validate ci-build-scan-evidence` y confirmar que pasa
