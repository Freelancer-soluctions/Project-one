# Tasks

## 1. Export tar + upload artifact (build.yml)

- [ ] 1.1 Verify that the tar export already exists in job `artifact-content-validation` (build.yml, `outputs: type=docker`, `provenance: false`, `sbom: false`) and reuse/upload that tar as the immutable transfer artifact instead of creating a duplicate export. If a separate export is needed (different build-args), document why. Verify the tar is created and uploaded
- [ ] 1.2 Add step that generates `digest-manifest.json` with fields: `indexDigest` (from `steps.push.outputs.digest` — this IS the index digest when attestations are present), `platformDigest` (MANDATORY — obtained by inspecting the pushed ref with `crane digest` or `docker buildx imagetools inspect` at Stage 3, before the gate), `commitSha`, `timestamp`, `trivyVersion`, `syftVersion` and verify the JSON is valid. The Stage 5 gate compares platform-to-platform per design D3 (platform manifest of the tar vs platform manifest of the push)
- [ ] 1.3 Add `actions/upload-artifact` v4 step that uploads `image.tar` + `digest-manifest.json` + SBOM + scan report as a single artifact with `retention-days: 90` (configurable) and verify upload succeeds in a PR run
- [ ] 1.4 Verify the artifact appears in the GitHub Actions UI with correct retention and all files present

## 2. Gate de digest en Stage 5

- [ ] 2.1 Add job/step in the Stage 5 workflow (deploy.yml o workflow de promoción, creado por change futuro o existente) that downloads the artifact from Stage 3 (by run ID or artifact name) and reads `digest-manifest.json`. Si el workflow de Stage 5 no existe aún, crearlo como parte de este change o documentar la dependencia. Verify download succeeds
- [ ] 2.2 Add comparison step: read `platformDigest` (MANDATORY field) from the Stage 3 manifest, compare with the platform digest reported by the Stage 5 push to registry (obtained by inspecting the pushed ref), exit 1 if they differ (fail-closed). The comparison MUST be platform-to-platform per design D3 (platform manifest of the tar vs platform manifest of the push). Index-to-index comparison is NOT sufficient. Verify the gate passes when digests match and blocks when they differ
- [ ] 2.3 Document in the gate that the comparison is manifiesto-con-manifiesto (index digest ≠ platform manifest digest when attestations are present) and verify the comment is in the workflow
- [ ] 2.4 Verify with a test run that a mismatched digest blocks the pipeline (fail-closed)

## 3. Documentación

- [ ] 3.1 Document the candidate registry alternative (`crane copy @digest`) in `docs/CONTEXT-CICD.md` §29 as an alternative transport and verify the section exists
- [ ] 3.2 Investigate whether `provenance: mode=max` leaks build-args (Docker warning) and document the finding — regardless of outcome — in `docs/CONTEXT-CICD.md` §29
- [ ] 3.3 Document the three resolved decisions in `docs/CONTEXT-CICD.md` §29: (a) multi-arch solo amd64, (b) env vars nunca en artifact (Stage 6 las inyecta), (c) manifiesto de entradas eliminado como redundante (version.json + etiquetas OCI + provenance mode=max) and verify the section exists

## 4. Verification

- [ ] 4.1 Run `openspec validate ci-build-transfer-package` and verify it passes
- [ ] 4.2 Trigger a full pipeline run (Stage 3 → Stage 5) and verify the artifact is generated and the digest gate passes
- [ ] 4.3 Verify Stage 4 consumes the tar artifact (no rebuild) and the image loads correctly with `docker load`
