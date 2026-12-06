# Tasks

## 1. Workflow restructure (build.yml)

- [ ] 1.1 Restrict job `image` permissions to `contents: read` + `packages: write` only (remove `id-token: write` and `attestations: write` if present). Note: `packages: write` is retained because Stage 3 publishes to GHCR and downstream jobs consume by digest (deviation from box item 2 "SIN packages:write", documented for auditability). Verify `build.yml` still passes schema validation
- [ ] 1.2 Create new job `attest` with `needs: [image]`, permissions `id-token: write` + `attestations: write` + `contents: read`, consuming `steps.push.outputs.digest` from job `image` and verify the job runs after `image` succeeds
- [ ] 1.3 Add step in job `attest` that runs `actions/attest-build-provenance` (or `actions/attest`) with `subject-digest: ${{ needs.image.outputs.digest }}` and `push-to-registry: true` and verify attestation is published to GHCR
- [ ] 1.4 Verify with a PR run that the build job no longer has `id-token: write` and the attest job succeeds independently

## 2. zizmor verification (gate existente)

- [ ] 2.1 Verify that `build.yml` and the Stage 5 signing workflow pass the existing zizmor gate (zero findings) — check `persist-credentials: false`, SHA-pinning, and minimal permissions and verify no new findings
- [ ] 2.2 Confirm zizmor scans all workflow files (build.yml, ci.yml, deploy.yml, security.yml) — already configured in `.github/zizmor.yml` — and verify output appears in Step Summary
- [ ] 2.3 Document the runner policy and zizmor gate reference in `docs/CONTEXT-CICD.md` §29 and verify the section exists

## 3. Runner policy documentation

- [ ] 3.1 Document runner policy in `docs/CONTEXT-CICD.md` §29: GitHub-hosted by default (ephemeral); self-hosted only with `--ephemeral`; minimal permissions per job; `persist-credentials: false` on all checkouts and verify the section exists
- [ ] 3.2 Verify all existing checkouts in `build.yml` and `ci.yml` have `persist-credentials: false` and fix any that don't

## 4. Verification

- [ ] 4.1 Run `openspec validate ci-build-runner-hardening` and verify it passes
- [ ] 4.2 Trigger a PR workflow run and verify zizmor reports findings (advisory) and the attest job runs after image push
- [ ] 4.3 Confirm the build job permissions show only `contents: read` + `packages: write` in the GitHub Actions UI
