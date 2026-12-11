# Tasks: ci-stage5-candidate-registry

> **Estado**: implementado en working tree (2026-12-10), sin push real. Los pasos que exigen registry/GitHub Actions
> quedan marcados como pendientes de verificación runtime.

## 1. Stage 3: publicar candidate

- [x] 1.1 En `build.yml`, job `image`: añadir push a `ghcr.io/.../app:sha-<short>` (además del export de tar)

  > Implementado como `type=sha,format=short,prefix=candidate-sha-` → `candidate-sha-<short>`. **Desviación
  > deliberada**: el tag de candidato NO es `sha-<short>` a secas; ese namespace se reserva a producción y solo lo
  > escribe Stage 5 tras el digest-gate. Se conserva `sha-<commit>` (`type=sha,format=long`) para `trivy`/`validate`.
  > El artifact `transfer-package` sigue existiendo como backup (retención 30d), pero Stage 5 ya no lo necesita en el
  > camino feliz.

- [ ] 1.2 Verificar que el candidate tag se crea con el digest correcto

  > **Pendiente de runtime**: requiere un push real a `main` y comprobar en GHCR que
  > `candidate-sha-<short>` apunta al `indexDigest` del `digest-manifest.json` (el gate de `publish` lo exige en cada
  > run, así que un fallo se verá como `CANDIDATE MISMATCH`).

- [x] 1.3 Añadir `sha-<short>` al digest-manifest.json (para trazabilidad)

  > `candidateTag` en `scripts/ci/transfer-package-manifest.mjs`, derivado de `commitSha` con
  > `candidateTag()` (`scripts/ci/candidate-promotion.mjs`); se pasa explícito `candidate-sha-${GITHUB_SHA::7}` desde
  > `build.yml`. Cubierto por `transfer-package-manifest.test.mjs`.

## 2. Stage 5: promoción por digest

- [x] 2.1 En job `publish`: cambiar `crane push` por `crane copy candidate@digest → sha-<short>` (promoción por digest). El tag `vX.Y.Z` lo crea el job `version` (Cambio 2).

  > Implementado con **buildx**, no crane: `docker buildx imagetools create -t <image>:sha-<short>
<image>@<platformDigest>` (crane no está en `mise.toml`; añadirlo exige regenerar `mise.lock`). El tag `vX.Y.Z`
  > sigue creándolo únicamente `version`.

- [x] 2.2 Verificar que el digest se preserva (post-push check)

  > Se mantiene `scripts/ci/published-digest-verify.mjs` (config digest publicado == `tarConfigDigest`) y `digest-gate`
  > lo repite con `--expected-digest`. Verificación runtime pendiente de un push real.

- [x] 2.3 Añadir fallback: si candidate no existe, usar transfer-package (tar)

  > `publish` inspecciona `candidate-sha-<short>`; solo si GHCR responde `not found`/`manifest unknown`/404 descarga
  > `transfer-package` y publica con `docker load` + `docker push`. Un candidato con OTRO digest NO cae al fallback
  > (fail-closed).

## 3. Transfer-package como backup

- [x] 3.1 Mantener `transfer-package` artifact (retención 90d) como backup

  > Se mantiene como backup, con retención **30d** (ver 3.3). Se añade `transfer-manifest` (solo el
  > `digest-manifest.json`) para que `transfer-gate`/`publish` no descarguen el tar.

- [x] 3.2 Documentar que el candidate tag es la fuente de verdad

  > `docs/CONTEXT-CICD.md` §29.14 y §29.11; bloque Stage 5 de `docs/ci-cd/ci-cd-pipeline-empresarial.md`; comentarios
  > de cabecera de `build.yml` y `stage5-packaging.yml`.

- [x] 3.3 Reducir retención del transfer-package a 30d (suficiente para auditoría)

  > `retention-days: 30` en `transfer-package` y `transfer-manifest`.

## 4. Tests

- [x] 4.1 Positive: candidate existe → crane copy → digest preservado → tag sha-<short> creado

  > Cubierto a nivel unitario: `candidate-promotion.test.mjs` (tag derivado + candidato == `indexDigest`) y
  > `transfer-package-manifest.test.mjs` (`candidateTag`). La promoción real con `imagetools create` y la igualdad de
  > digest post-push requieren runtime.

- [x] 4.2 Negative: candidate no existe → fallback a transfer-package

  > Implementado en el step Bash `Verify candidate tag` (`source=tar` + `::warning::`), sin test unitario (depende del
  > registry). Verificación runtime pendiente.

- [x] 4.3 Negative: digest mismatch → fail-closed

  > `verifyCandidateManifest` devuelve `CANDIDATE MISMATCH`; test unitario + CLI (exit 1). El workflow no tiene
  > fallback ante mismatch.

## 5. Documentación

- [x] 5.1 Actualizar `docs/CONTEXT-CICD.md` §29 con candidate-registry

  > Nueva §29.14 (Fuentes pasa a §29.15), §29.11 y §28 actualizadas.

- [x] 5.2 Actualizar `docs/ci-cd/ci-cd-pipeline-empresarial.md` Stage 5 con promoción

  > `transfer-gate`/`publish` describen la promoción por digest y el fallback al tar.
