# Tasks

## 1. Job en build.yml

- [x] 1.1 Job `oci-labels-version-coherence` (`Build: OCI Labels & Version Coherence`), `needs: [image,
artifact-content-validation]`, `timeout-minutes: 10`, `permissions: { contents: read, packages: read }`,
      checkout SHA-pinned con `persist-credentials: false` y `fetch-depth: 0`, `download-artifact` y `login-action`
      SHA-pinned
- [x] 1.2 Fuente de la imagen: **no** existe tar del job `image` (no puede pushear y exportar a la vez). Se extrae
      `version.json` del tar de `artifact-content-validation` y se comparte como artifact `image-version-json` (1 día);
      en push/merge queue se hace `docker pull` de la imagen **publicada por digest** para leer las labels
- [x] 1.3 Guard de existencia de `version.json`: el step de extracción falla con `::error` si no aparece en las capas
      del tar. **No hace falta `docker create`** (ni trap de cleanup): se lee con `tar -xOf` en streaming
- [x] 1.4 Etiquetas OCI leídas con `docker inspect --format '{{json .Config.Labels}}'` sobre la imagen publicada
- [x] 1.5 `version.json` leído del tar (sin `docker cp`)
- [x] 1.6 Verificación en `scripts/ci/verify-image-metadata.mjs`: (1) `version.json.revision` == commit, (2)
      `version.json.created` == fecha del commit (normalizada a UTC segundos), (3) label `revision` == commit, (4) label
      `created` == fecha del commit, (5) label `source` == `server_url/repository`, (6) label `version` == **tag** de
      release (compararla con `package.json` sería tautológico: metadata-action la deriva de ahí), (7) coherencia
      interna `version.json` ↔ labels
- [x] 1.7 Gate: sin `continue-on-error`; el script sale 1 ante cualquier fallo

## 2. Cablear al agregador

- [x] 2.1 `- oci-labels-version-coherence` añadido a `needs` de `build-quality-complete`. **No** hizo falta autorizar
      skips: el job corre en todos los eventos (en PRs valida solo `version.json`), así que el veredicto sigue siendo
      estricto sin excepciones

## 3. Documentación

- [x] 3.1 `docs/ci-cd/ci-cd-pipeline-empresarial.md`: caja ASCII QUALITY con `— BLOQUEANTE (PR: version.json;
push/merge queue: + labels)` (88 columnas intactas; no hay "Item 5", la caja no usa items numerados), fila de
      §23.4 actualizada, fila nueva en §23.5 y nota de estado implementado
- [x] 3.2 `docs/CONTEXT-CICD.md`: bullet en §28 (metadatos de build), detalle del job y del agregador en §29.7, y fila
      en el registro de jobs
- [x] 3.3 `docs/learning/quality-policy.md` §2: fila `oci-labels-version-coherence` (blocking)

## 4. Verificación final

- [x] 4.1 `npx openspec validate ci-oci-labels-coherence --strict` → _valid_
- [x] 4.2 Verificación funcional con imágenes sintéticas en formato `docker save` (no hay daemon Docker en esta
      máquina): `version.json` extraído del tar sano (`found=1`) y ausente en el mutado (`found=0`); CLI con labels y
      `version.json` coherentes → exit **0** (8 comprobaciones ✅); con tag distinto → exit **1**. La imagen real del
      repo y un pull real de GHCR no se pudieron ejecutar
- [x] 4.3 Fail-closed del agregador verificado por test unitario del modo `build-quality` (skip no autorizado de
      `artifact-content-validation` / del propio job → exit 1); no ejecutado todavía en un run real de Actions
- [x] 4.4 `npx vitest run --config config/vitest/vitest.scripts.config.js` → **493 tests / 31 archivos** en verde
      (21 nuevos de `verify-image-metadata`, incluido el caso `Config.Labels = null` → fail-closed)

## Correcciones post-revisión (2026-12-03)

- **Continuación de línea rota en el step de `version.json` (bloqueante).** `--revision "${{ github.sha }}" \ # zizmor:
ignore[template-injection]` cerraba el comando: el `\` escapaba el espacio y el comentario pasaba a ser argumento,
  así que el step habría fallado en el primer run. Corregido con indirección por `env`
  (`EXPECTED_REVISION`/`EXPECTED_CREATED`/`EXPECTED_SOURCE`), que es además la mitigación recomendada de zizmor: el
  mismo cambio baja los hallazgos de 22 a 17 en `build.yml`. Verificado: `version.json` coherente → exit 0; sha
  distinto → exit 1; actionlint/yamllint 0.
