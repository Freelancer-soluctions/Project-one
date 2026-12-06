# Tasks

## 1. Implementación

- [x] 1.1 Añadir job `build-security-complete` en `build.yml` como agregador estricto (`if: always()`, `needs: [image, trivy]`, veredicto fail on failure/cancelled)
- [x] 1.2 `build-complete` (build.yml) contiene `build-security-complete` en `needs` (build.yml:736-739: `build-substage-complete`, `build-security-complete`, `build-quality-complete`)
- [x] 1.3 Extender `scripts/ci/stage-aggregator-verdict.mjs` con modo `build-security` (MODE_LABELS + isSkipAuthorized) y añadir tests en `stage-aggregator-verdict.test.mjs` (patrón `npm run test:scripts`)
- [ ] 1.4 Vincular `Build Security Complete` como required check independiente en ruleset 21227644 vía GET → modify → PUT (patrón `Governance: PR Body Lint`, CONTEXT-CICD §3.2/§29.6). Requiere ≥1 run real + confirmación del usuario — **run real ya existe** (PR #210 + main), solo falta confirmación del owner
- [x] 1.5 Ejecutar `actionlint` sobre `build.yml` y confirmar que pasa

## 2. Verificación

- [ ] 2.1 Verificar que un `Build Security Complete` rojo bloquea un PR de prueba (gate real) — requiere 1.4 hecho primero
- [x] 2.2 Ejecutar `openspec validate ci-build-security-aggregator` y confirmar que pasa
