# Tasks

## 1. Implementación

- [x] 1.1 Añadir job `build-security-complete` (`Build Security Complete`) en `build.yml` como agregador estricto: `if: always()`, `needs: [image, trivy]`, veredicto fail on `failure`/`cancelled`/`skipped` no autorizado
- [x] 1.2 Extender `scripts/ci/stage-aggregator-verdict.mjs` con modo `build-security` (MODE_LABELS + `EVENT_NAME` para autorizar el skip de `trivy` solo en `pull_request`, fail-closed si el evento falta) y tests en `stage-aggregator-verdict.test.mjs` (9 casos nuevos; `npm run test:scripts`)
- [x] 1.3 Añadir checkout step en el job `build-security-complete` (el script necesita repo checkout)
- [ ] 1.4 Vincular `Build Security Complete` como required check independiente en ruleset 21227644 vía GET → modify → PUT (patrón `Governance: PR Body Lint`, CONTEXT-CICD §3.2/§29.6). Requiere ≥1 run real + confirmación del usuario — **bloqueado**: sin push autorizado no hay run
- [x] 1.5 Ejecutar `actionlint` sobre `build.yml` y confirmar que pasa
- [x] 1.6 Documentar en `docs/CONTEXT-CICD.md` §29.6 el agregador, la limitación cross-workflow (sustituida por required check independiente) y el procedimiento de binding; actualizar §3.2, la tabla de jobs y la convención de nombres

## 2. Verificación

- [ ] 2.1 Verificar que un `Build Security Complete` rojo bloquea un PR de prueba (gate real) — requiere 1.4 hecho primero
- [x] 2.2 Ejecutar `openspec validate ci-build-security-aggregator` y confirmar que pasa

## Notas de alcance

- El design pedía `build-complete.needs += build-security-complete`: imposible (`needs` no cruza workflows). El enforcement equivalente es el required check independiente (1.4); hasta entonces el check se reporta y no bloquea. No se movió ningún control de seguridad a `ci.yml` (fuera de scope).
