# Tasks

## 1. Config de container-structure-test

- [x] 1.1 ~~Crear `scripts/ci/generate-cst-yaml.mjs` con el SHA~~ → **descartado**: la única parte dinámica era la
      label `org.opencontainers.image.revision`, que la inyecta `docker/metadata-action` en el job `image`. Un job que
      reconstruye la imagen tendría que fijar esa label él mismo y luego comprobarla (tautología). La coherencia de
      labels queda para `oci-labels-version-coherence` (imagen publicada por digest)
- [x] 1.2 Config **estática** `apps/server/cst-config.yaml`: presentes (`dist/version.json`, `dist/bin/index.js`,
      `package.json`, `prisma/schema.prisma`, `node_modules` raíz), ausentes (`.git`, `.env`, `.env.local`,
      `.env.production`, `apps/server/tests`, `dist/tests`) y metadatos (`user: app`, `envVars` NODE_ENV=production,
      `unboundEnvVars` de secretos). Corregido: la clave de CST es `envVars` (no `env`), la comparación de env es
      subset, `user` es exact-match contra el **nombre** (`app`, no `1001`), y las labels no se assertan
- [x] 1.3 Validada contra CST 1.22.1: 13/13 PASS (exit 0) sobre una imagen sintética sana y 8 pass / 5 fail (exit 1)
      sobre la mutada

## 2. Job en build.yml

- [x] 2.1 Exportación del tar **dentro del job de validación** (no se modifica `image`: `docker/build-push-action` no
      puede pushear y exportar en la misma invocación, y en PRs no hay push):
      `outputs: type=docker,dest=${{ runner.temp }}/server-image.tar`, `cache-from: type=gha,scope=server-image`,
      `provenance: false`, `sbom: false`, build-args `GITHUB_SHA` + `SOURCE_DATE_EPOCH`
- [x] 2.2 Job `artifact-content-validation` (`Build: Artifact Content Validation`): `needs: image`,
      `timeout-minutes: 20`, `permissions: { contents: read }`, checkout SHA-pinned con `persist-credentials: false`,
      `--driver tar` y `--config apps/server/cst-config.yaml`
- [x] 2.3 CST pineado en `mise.toml` (`aqua:GoogleContainerTools/container-structure-test = "1.22.1"`) con `mise.lock`
      regenerado (checksums por plataforma); en CI se instala con `jdx/mise-action` (`install: false`) +
      `mise install --locked`. `mise lock --check` exit 0
- [x] 2.4 Gate: sin `continue-on-error`; el step usa `set -o pipefail` para que el `tee` del reporte no enmascare el
      exit code de CST
- [x] 2.5 Reporte `reports/cst-report.txt` (salida de CST + resultado del glob sweep) subido como artifact
      `artifact-content-validation`, `if: always()`, `if-no-files-found: warn`, `retention-days: 7`
- [x] 2.6 Glob sweep (CST no expresa patrones): recorre las capas del mismo tar en streaming y falla si aparece
      `.env*`, `*.test.*` o `*.spec.*`

## 3. Agregador `build-quality-complete`

- [x] 3.1 Agregador en `build.yml`: `name: Build Quality Complete`, `if: always()`,
      `needs: [image, artifact-content-validation]`, `timeout-minutes: 5`, `contents: read`
- [x] 3.2 Modo `build-quality` añadido a `scripts/ci/stage-aggregator-verdict.mjs` (`MODE_LABELS`,
      `DISABLED_JOBS['build-quality'] = new Set()`, sin skips event-scoped, fail-closed)
- [x] 3.3 Tests en `stage-aggregator-verdict.test.mjs`: 5 casos nuevos (success, skip no autorizado en los 3 eventos,
      failure/cancelled, `missing`, CLI 0/1). Suite completa: **42 tests pass** (verificado en esta revisión)

## 4. Binding al ruleset (gate real)

- [x] 4.1 Procedimiento documentado en `docs/CONTEXT-CICD.md` **§29.7** (GET → modify → PUT, nombre congelado
      `Build Quality Complete`, confirmar el contexto reportado, riesgo de binding prematuro)
- [ ] 4.2 **NO ejecutado**: verificar el binding con un PR de prueba requiere ≥1 run real y confirmación del owner, y el
      `PUT` sobre el ruleset 21227644 es una mutación externa fuera del repo. Hoy el agregador se reporta pero **no**
      bloquea el merge

## 5. Documentación

- [x] 5.1 `docs/ci-cd/ci-cd-pipeline-empresarial.md`: caja ASCII QUALITY con `— BLOQUEANTE` en Artifact Content
      Validation (88 columnas intactas; la premisa "Item 4" no existía, no hay items numerados), fila de §23.4
      actualizada, fila nueva en §23.5 y nota de estado implementado con el binding como pendiente
- [x] 5.2 `docs/CONTEXT-CICD.md` §29.7 con job, agregador, decisión de rebuild, limitación estructural, binding y estado
      real de CST
- [x] 5.3 `docs/learning/quality-policy.md` §2: fila del job + agregador (blocking, binding pendiente)

## 6. Verificación final

- [x] 6.1 `npx openspec validate ci-artifact-content-validation --strict` → _valid_
- [x] 6.2 `actionlint .github/workflows/build.yml` → 0; `yamllint` sobre el workflow y `apps/server/cst-config.yaml` → 0
- [x] 6.3 `npx vitest run --config config/vitest/vitest.scripts.config.js scripts/ci/stage-aggregator-verdict.test.mjs`
      → 32/32 pass
- [x] 6.4 Exit codes de CST comprobados con `--driver tar`: **0** (13/13 PASS) y **1** (5 fallos) sobre imágenes
      sintéticas en formato `docker save`, porque en esta máquina no hay daemon Docker. La imagen real del repo no se
      pudo construir ni validar localmente
- [x] 6.5 Fail-closed del agregador verificado por test unitario (`build-quality` con `failure`/`cancelled`/`skipped`/
      `missing` → exit 1); no ejecutado todavía en un run real de Actions

## Correcciones post-revisión (2026-12-03)

- **Glob sweep con falso positivo sobre `node_modules` de terceros (bloqueante).** El sweep aplicaba el patrón a todas
  las capas, `app/node_modules` incluido. El paquete publicado de `bcrypt` 6.0.0 —dependencia de producción del
  server— trae `test/*.test.js` (5 archivos verificados en `node_modules/bcrypt/test/`), así que el gate habría fallado
  en **todos** los runs sobre la imagen real y habría teñido de rojo `Build Quality Complete`. Corregido: las rutas
  bajo `app/(apps/server/)?node_modules/` se listan como `IGNORED (terceros)` y no deciden el veredicto; las
  violaciones del código propio (`.env`, `*.test.*`, `*.spec.*`) siguen fallando. Verificado con tars sintéticos:
  solo el archivo de terceros → exit 0; `apps/server/.env` + `dist/foo.test.js` → exit 1.
