# Tasks

## 1. Implementación

- [x] 1.1 Escribir tests fallando en `scripts/ci/validate-sbom.test.mjs` para: SBOM sin `serialNumber` (violación), SBOM sin `components` (violación), componente sin `purl` (violación), SBOM sin `metadata.tools` (violación), SBOM sin `metadata.timestamp` (violación), SBOM válido (aceptado), y archivo inexistente (fail-closed)
- [x] 1.2 Implementar `scripts/ci/validate-sbom.mjs` con validación de campos CISA 2026 (serialNumber, version, components con name/version/purl, metadata.tools con name, metadata.timestamp; supplier descartado en 1.7/D6); fail-closed si el SBOM no existe o no parsea. Ejecutar `npm run test:scripts` y confirmar que pasan
- [x] 1.3 Añadir step "Verify SBOM integrity (CISA 2026 minimum elements)" en el job `image` de `build.yml` después de `Build and push`, antes de `Attest build provenance`, ejecutando `node scripts/ci/validate-sbom.mjs <sbom-path>`
- [x] 1.4 Ejecutar `node scripts/ci/validate-sbom.mjs` sobre un SBOM de ejemplo y confirmar 0 errores
- [x] 1.5 Ejecutar `actionlint` sobre `build.yml` y confirmar que pasa
- [x] 1.6 Actualizar `docs/CONTEXT-CICD.md` §29 con el detalle de la validación (campos CISA 2026, fail-closed, deviation fs-SBOM vs image SBOM)
- [x] 1.7 Ajustar la validación al output real de Trivy 0.77 / CycloneDX 1.7 (verificado sobre un `package-lock.json` real, 767 componentes): aceptar `metadata.tools` como objeto `{components}` y como array legacy; eximir `version`/`purl` en componentes `application`/`container`; retirar `supplier` como requerido (D6)

## 2. Verificación

- [x] 2.1 Ejecutar el job `image` en un PR de prueba y confirmar que el step de validación SBOM pasa con el SBOM actual (validado en PR #211: "SBOM validation OK: 1410 components, all CISA 2026 minimum elements present.")
- [x] 2.2 Ejecutar `openspec validate ci-build-sbom-validation` y confirmar que pasa
