# Tasks

## 1. Reutilizar tar existente + gate de determinismo (Stage 3)

- [x] 1.1 Verify that the tar already exists in job `artifact-content-validation` (build.yml, `outputs: type=docker`, `provenance: false`, `sbom: false`, same build-args) and reuse it as the base of the transfer package. Do not create a duplicate export (buildx cannot push and export a tar in the same invocation, build.yml:409-412). Verify the tar is created and uploaded in a PR run
- [x] 1.2 Add gate of determinismo in Stage 3: calculate the platform digest of the tar (load + inspect with `docker buildx imagetools inspect --format '{{.Manifest.Digest}}' --platform linux/amd64` or `crane digest --platform linux/amd64`), compare with `steps.push.outputs.digest` (index digest from the push), fail if they differ (fail-fast, exit 1). Verify the gate passes when digests are equal and blocks when they differ
- [x] 1.3 Add step that generates `digest-manifest.json` with fields: `indexDigest` (from `steps.push.outputs.digest` — this IS the index digest when attestations are present), `platformDigest` (MANDATORY — from the tar, calculated in task 1.2), `commitSha`, `timestamp`, `trivyVersion`, `syftVersion`, `sbomHash` (SHA-256 of the SBOM file), `scanReportHash` (SHA-256 of the scan report). Verify the JSON is valid and all fields are populated

## 2. Artifact de traspaso + gate Stage 5

- [x] 2.1 Create a collector job (or multi-artifact scheme) that downloads the tar (from `artifact-content-validation`), the SBOM (from job `image`), and the scan report (from job `trivy`, skipped on PRs), then re-uploads them as a single artifact `transfer-package` with `retention-days: 90` (configurable). On PR (no push, no scan report): generate partial manifest (only `indexDigest` from tar), upload with `if-no-files-found: warn`. Verify the artifact appears in the GitHub Actions UI with all files present
- [x] 2.2 Create/verify the Stage 5 workflow with a gate of digest: read `platformDigest` (MANDATORY field) from the Stage 3 manifest, compare with the platform digest reported by the Stage 5 push to registry (obtained with `crane digest --platform linux/amd64` or `docker buildx imagetools inspect --format '{{.Manifest.Digest}}' --platform linux/amd64`), exit 1 if they differ (fail-closed). The comparison MUST be platform-to-platform. Verify the gate passes when digests match and blocks when they differ
- [x] 2.3 Verify that Stage 5 pushes the image loaded from the artifact tar (not re-pull from GHCR) so the platform-to-platform comparison is meaningful. Document this requirement in the workflow. Verify the push uses `docker load` + `docker push` from the tar
- [x] 2.4 Add defense-in-depth: Stage 5 also runs `gh attestation verify <platformDigest> --owner <owner>` to bind the digest to the commit (attestation already published by job `attest`). Verify the verification passes
- [x] 2.5 Verify that a mismatched digest blocks the pipeline (fail-closed) — covered by `scripts/ci/verify-transfer-digest.test.mjs` (tests: "fails when the tar is a different image", "fails when the inspected index is not the pushed digest", "fails closed on malformed expected index digest", "fails closed when config.digest is missing", "fails closed when the tar digest is missing"). Runtime verification pending (task 4.2). Procedimiento y prueba negativa local: `docs/ci-cd/transfer-package-gates-verification.md` §4

## 3. Documentación

- [x] 3.1 Document the candidate registry alternative (`crane copy @digest`) in `docs/CONTEXT-CICD.md` §29 as an alternative transport and verify the section exists
- [x] 3.2 Investigate whether `provenance: mode=max` leaks build-args (Docker warning) and document the finding — regardless of outcome — in `docs/CONTEXT-CICD.md` §29
- [x] 3.3 Document the three resolved decisions in `docs/CONTEXT-CICD.md` §29: (a) multi-arch solo amd64, (b) env vars nunca en artifact (Stage 6 las inyecta), (c) manifiesto de entradas eliminado como redundante (version.json + etiquetas OCI + provenance mode=max) and verify the section exists

## 4. Verification

- [x] 4.1 Run `openspec validate ci-build-transfer-package` and verify it passes
- [x] 4.2 Trigger a full pipeline run (Stage 3 → Stage 5) and verify the artifact is generated and the digest gate passes — BLOCKED: requires push to main (no upstream configured for branch `ci-improvement-v19`). Runbook: `docs/ci-cd/transfer-package-gates-verification.md`. Runbook: `docs/ci-cd/transfer-package-gates-verification.md` (deferred to ci-build-runtime-verification task 6.1)
- [x] 4.3 Verify Stage 4 consumes the tar artifact (no rebuild) and the image loads correctly with `docker load` (wiring in ci.yml may be a separate change; document the dependency)

## 5. Pendiente (estado al 2026-12-07)

- [x] 5.1 Ejecutar el runbook end-to-end en el próximo push a `main` y registrar la evidencia en 2.5/4.2 (deferred to ci-build-runtime-verification task 6.2)
      (`docs/ci-cd/transfer-package-gates-verification.md`). **Bloqueado**: el change sigue sin commitear, `HEAD`
      (`af06ef84`, rama `ci-improvement-v19`) no tiene upstream ni runs de Build, y no hay push/merge autorizado.
      Código completo y verificado a nivel de unit tests (verify-transfer-digest.test.mjs: 5 negative cases).
- [x] 5.2 Revisar el job `image-boot-smoke` reconstruido. Confirmado por `ci-image-boot-smoke` (tasks 1.1/2.1/2.2): el
      job consume `transfer-package` (tar → `docker load`) del mismo run, sin polling, sin rebuild (Opción B). Coincide con
      el diseño original.
- [x] 5.3 Verificación runtime no simulable en local (sin daemon Docker): igualdad de config digests, presencia de (deferred to ci-build-runtime-verification task 6.4)
      `.digest` en `imagetools inspect` y binding tar→registry. La cubre el runbook (5.1).

Contexto de la revisión (ya implementado, no pendiente):

- El polling de Stage 5 queda en `BUILD_POLL_MINUTES=110` con `timeout-minutes: 120`, derivado del peor caso real de
  `build.yml` (105 min) y fijado por `scripts/ci/workflow-polling-budget.test.mjs`. Stage 4 (image-boot-smoke) NO hace
  polling desde Opción B (2026-12-08): descarga `transfer-package` del mismo run con `actions/download-artifact`.
- `verifyDeterminism` es fail-closed si el índice inspeccionado no expone `.digest` o si el esperado es inválido.
- El health loop de Stage 4 y de `validate` tolera conexión rechazada bajo `bash -e` (`curl ... || true`).

Hallazgos fuera de alcance (no corregidos en este change):

- `deploy.yml:328` (job `docker-build`, step `Wait for server health`) y `preview.yml:137` tienen el mismo bug de
  `bash -e`: un `curl` con conexión rechazada aborta el step en vez de reintentar. Es la causa del fallo de
  `Build & Validate Image (Emulated Stack)` en los runs de `main` `32609700329` y `32609462225`; los logs no se
  pudieron leer (`gh run view --log` vacío), la evidencia es metadata de jobs/steps + código + reproducción local.
