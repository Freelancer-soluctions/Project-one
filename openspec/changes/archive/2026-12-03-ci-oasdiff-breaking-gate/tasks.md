# Tasks

## 1. Crear `.oasdiff.yaml` en la raíz

- [x] 1.1 Crear `.oasdiff.yaml` con `fail-on: ERR` y documentar la precedencia (input > yaml > defaults). El archivo es la política versionada que usa `oasdiff breaking origin/main:apps/server/openapi.yaml HEAD:apps/server/openapi.yaml` en local y la action en CI (la lee de `$GITHUB_WORKSPACE`)
- [x] 1.2 Documentar el formato de excepciones en el propio `.oasdiff.yaml`. **Corrección**: `err-ignore` es un archivo de patrones regex (uno por línea) y **no** soporta fechas de expiración; la caducidad es política de revisión, no del formato. Alternativa preferida: `severity-levels` (`<check-id> none`). No se crea `oasdiff-err-ignore.txt`: un archivo vacío no aporta y el formato solo tiene sentido con excepciones reales

## 2. Añadir job `api-breaking-changes` en ci.yml

- [x] 2.1 Base en el clon: `fetch-depth: 0` en el checkout (precedente `api-contract`), sin `git fetch` explícito — interpolar `${{ github.base_ref }}` en `run:` está prohibido por el PRD (regla #5) y `--depth=1` dejaría el grafo shallow
- [x] 2.2 Job junto a `api-contract` (`ci.yml:2988-3062`), path-scoped `server` + `pull_request`, `needs: repo-discovery`, `permissions: contents: read, pull-requests: write`, `persist-credentials: false`, `name: 'Prebuild Quality: API Breaking Changes'`, `timeout-minutes: 5`
- [x] 2.3 Guard `Resolve base spec availability` con dos casos: `origin/<base_ref>` ausente → `exit 1` (fail-closed); spec ausente en la base → `exists=false` + `::notice::` (primera publicación del contrato)
- [x] 2.4 Step de oasdiff con `base: 'origin/${{ github.base_ref }}:apps/server/openapi.yaml'`, `revision: 'HEAD:apps/server/openapi.yaml'`, `fail-on: ERR`, `output-to-file: oasdiff-report.txt`. Pin `oasdiff/oasdiff-action/breaking@533dbf3adf9462a3f4fe58bd61231c977d837342 # v0.2.3` (verificado: sub-ruta `/breaking`, la raíz del repo no tiene `action.yml`)
- [x] 2.5 Upload de `oasdiff-report.txt` (`oasdiff-breaking-report`, 30 días) con `if: always() && hashFiles('oasdiff-report.txt') != ''`. El entrypoint de la action escribe el archivo solo cuando hay breaking changes (verificado en `breaking/entrypoint.sh` → `write_output`), así que la evidencia aparece en el caso que la necesita y el guard evita el upload vacío en un pass limpio

## 3. Cablear al agregador

- [x] 3.1 `api-breaking-changes` añadido a `SERVER_JOBS` en `scripts/ci/quality-aggregator-verdict.mjs` (skip autorizado solo si el área `server` no cambió)
- [x] 3.2 Caso de test en `scripts/ci/quality-aggregator-verdict.test.mjs` (skip con `server=false` autorizado / con `server=true` no autorizado)
- [x] 3.3 `npm run test:scripts` en verde (467 tests, 30 archivos)
- [x] 3.4 `- api-breaking-changes` en `needs` de `prebuild-quality-complete` (`ci.yml:4020`) con comentario del cambio

## 4. Actualizar documentación

- [x] 4.1 `docs/ci-cd/ci-cd-pipeline-empresarial.md` (diagrama §23.3, caja QUALITY): oasdiff pasa de `[pendiente de implementar]` a `[Stage 2, implementado]`
- [x] 4.2 Misma caja, nota del Stage 3: `oasdiff: pendiente` → `oasdiff: implementado (breaking)`
- [x] 4.3 Matriz §23.4 (no §23.3.2): fila `QUALITY | API Breaking Changes (oasdiff)` con posición `ANTES del build` y el cableado al agregador
- [x] 4.4 §49: corregidos los links `Tufin/oasdiff` → `oasdiff/oasdiff` (+ `oasdiff/oasdiff-action`), corregida la afirmación del gate (`fail-on: ERR`, no version bump) y reemplazado el YAML obsoleto de §49.9 (usaba una CLI inexistente `@oasdiff/cli`) por el job implementado
- [x] 4.5 `docs/CONTEXT-CICD.md` §21 renombrada a "gates de drift y de compatibilidad" + nueva §21.1 con job, política, precedencia/anti-tamper, guard, action pinneada, evidencia y cableado
- [x] 4.6 Comando local documentado en `.oasdiff.yaml`, en §49.9 y en `CONTEXT-CICD.md` §21.1: `oasdiff breaking origin/main:apps/server/openapi.yaml HEAD:apps/server/openapi.yaml`

## 5. Verificación

- [x] 5.1 `openspec validate ci-oasdiff-breaking-gate --strict` en verde
- [ ] 5.2 PR deliberado con breaking change (quitar un campo obligatorio de respuesta) verificando job rojo + agregador rojo — **requiere push autorizado y un run real de Actions**
- [ ] 5.3 PR con cambio no-breaking verificando job verde — **requiere push autorizado y un run real de Actions**
- [ ] 5.4 RTM en `docs/traceability/ci-oasdiff-breaking-gate.md` — **no aplica**: el directorio solo contiene una RTM de un change no relacionado (`revive-client-provider-orders`); este change no abre una
