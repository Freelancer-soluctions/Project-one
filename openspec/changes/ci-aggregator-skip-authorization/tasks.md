# Tasks

## Fix 1: Checkout faltante en 3 aggregators (CRITICAL)

- [ ] 1.1 Agregar `actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09` con `persist-credentials: false` a `postbuild-tests-complete` en `.github/workflows/ci.yml` (antes del step que ejecuta `stage-aggregator-verdict.mjs postbuild-tests`)
- [ ] 1.2 Agregar `actions/checkout` con `persist-credentials: false` a `postbuild-analysis-complete` (antes del step que ejecuta `stage-aggregator-verdict.mjs postbuild-analysis`)
- [ ] 1.3 Agregar `actions/checkout` con `persist-credentials: false` a `ci-complete` (antes del step que ejecuta `stage-aggregator-verdict.mjs ci-complete`)
- [ ] 1.4 Verificar que los 3 jobs pasan el test de YAML válido

## Fix 2: Autorizar skips en aggregators

- [ ] 2.1 Agregar `"lockfile-audit": false` al objeto `changes` en el step "Detect security-scope changes" del security aggregator en `.github/workflows/ci.yml`
- [ ] 2.2 Agregar `DISABLED_JOBS` set en `scripts/ci/quality-aggregator-verdict.mjs` con `api-breaking-changes`
- [ ] 2.3 Agregar `'workflow_dispatch'` a `EVENT_SCOPED_SKIPS['build-security'].attest` en `scripts/ci/stage-aggregator-verdict.mjs`
- [ ] 2.4 Agregar test cases para la nueva lógica de autorización en `quality-aggregator-verdict.test.mjs` y `stage-aggregator-verdict.test.mjs`
- [ ] 2.5 Verificar que los tests de quality-aggregator-verdict y stage-aggregator-verdict pasan

## Fix 3: Re-scopear lockfile-audit

- [ ] 3.1 Cambiar `if: false` a `if: github.event_name == 'pull_request' && (needs.repo-discovery.outputs.manifests == 'true' || needs.repo-discovery.outputs.lockfile == 'true')` en el job `lockfile-audit` en `.github/workflows/ci.yml`
- [ ] 3.2 Confirmar que lockfile-audit pasa (npm audit exit 0) en un PR con cambios de manifest; si falla, triagear CVEs
- [ ] 3.3 Verificar que el job se salta cuando no hay cambios de manifest/lockfile
- [ ] 3.4 Verificar que el job corre cuando hay cambios de manifest/lockfile

## Fix 4: Invalid base spec detection (ya implementado en d103eb78)

- [ ] 4.1 Verificar que el step "Resolve base spec availability" en `api-breaking-changes` detecta Error refs inválidos en el base spec
- [ ] 4.2 Verificar que el paso oasdiff se omite cuando `exists=false`
- [ ] 4.3 Verificar que el job reporta success (no skip) cuando `exists=false`

## Fix 5: CI_MINIMAL mode

- [ ] 5.1 Modificar el jq inline de `build-complete` (ci.yml) para autorizar el skip de `client-build`/`server-build` cuando `CI_MINIMAL=true`
- [ ] 5.2 Verificar que el aggregator no falla en modo minimal

## Fix 6: Test de wiring de checkout

- [ ] 6.1 Crear `scripts/ci/workflow-checkout-wiring.test.mjs` que verifique que todo job con `run: node scripts/ci/...` declare `actions/checkout`
- [ ] 6.2 Agregar el test a `npm run test:scripts`
- [ ] 6.3 Verificar que el test pasa

## Fix 7: Documentación

- [ ] 7.1 Actualizar `docs/CONTEXT-CICD.md` líneas 95/105-106 (estado de lockfile-audit: re-scoped, no `if: false`)
- [ ] 7.2 Actualizar `docs/CONTEXT-CICD.md` línea 944 (P2-3: build-complete CI_MINIMAL skip-authorization)
- [ ] 7.3 Actualizar `docs/CONTEXT-CICD.md` líneas 2077-2079 (api-breaking-changes authorization: skip autorizado cuando base spec inválido)
- [ ] 7.4 Actualizar `docs/CONTEXT-CICD.md` tabla de changelog con checkout fix + wiring test
- [ ] 7.5 Actualizar `docs/ci-cd/ci-cd-pipeline-empresarial.md` línea 4272 y §23 (descripción de lockfile-audit y skip authorization)

## Fix 8: Verificación final

- [ ] 8.1 Ejecutar `npm run test:scripts` (todos los tests pasan)
- [ ] 8.2 Validar YAML de ci.yml y build.yml
- [ ] 8.3 Push y verificar en CI
- [ ] 8.4 Confirmar que `CI Complete` pasa
- [ ] 8.5 Confirmar que solo `ESLint 10 Advisory` falla (advisory, non-blocking)
