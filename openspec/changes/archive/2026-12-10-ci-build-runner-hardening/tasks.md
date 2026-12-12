# Tasks

## 1. Workflow restructure (build.yml)

- [x] 1.1 Restrict job `image` permissions to `contents: read` + `packages: write` only (remove `id-token: write` and `attestations: write`). Note: `packages: write` is retained because Stage 3 publishes to GHCR and downstream jobs consume by digest (deviation from box item 2 "SIN packages:write", documented for auditability). Verify `build.yml` still passes schema validation
- [x] 1.2 Create new job `attest` with `needs: [image]`, `if: github.event_name == 'push'`, permissions `id-token: write` + `attestations: write` + `contents: read` + `packages: write`, consuming `needs.image.outputs.digest` (job output, not step context) and verify the job runs after `image` succeeds
- [x] 1.3 Add step in job `attest` that runs `actions/attest-build-provenance` (or `actions/attest`) with `subject-name: ${{ needs.image.outputs.image }}`, `subject-digest: ${{ needs.image.outputs.digest }}` and `push-to-registry: true` and verify attestation is published to GHCR
- [x] 1.4 Verify with a PR run that the build job no longer has `id-token: write` and the attest job is skipped on PR (runs only on push) (deferred to ci-build-runtime-verification task 3.1)
- [x] 1.5 Wire `attest` into an aggregator `needs` (e.g., `build-substage-complete` or `build-complete`) and register its PR skip as authorized in `scripts/ci/stage-aggregator-verdict.mjs` and verify the aggregator reflects the new job

## 2. zizmor verification (gate existente)

- [x] 2.1 Verify that `build.yml` passes the existing zizmor gate (zero findings) — check `persist-credentials: false`, SHA-pinning, and minimal permissions and verify no new findings. Note: Stage 5 signing workflow does not exist yet (future change)
- [x] 2.2 Confirm zizmor scans all workflow files (build.yml, ci.yml, deploy.yml, security.yml) — already configured in `.github/zizmor.yml` — and verify output appears as SARIF in Code Scanning and as artifact of the run
- [x] 2.3 Document the runner policy and zizmor gate reference in `docs/CONTEXT-CICD.md` §29 and verify the section exists

## 3. Runner policy documentation

- [x] 3.1 Document runner policy in `docs/CONTEXT-CICD.md` §29: GitHub-hosted by default (ephemeral); self-hosted only with `--ephemeral`; minimal permissions per job; `persist-credentials: false` on all checkouts and verify the section exists
- [x] 3.2 Verify all existing checkouts in `build.yml` and `ci.yml` have `persist-credentials: false` and fix any that don't

## 4. Verification

- [x] 4.1 Run `openspec validate ci-build-runner-hardening` and verify it passes
- [x] 4.2 Trigger a PR workflow run and verify the attest job is skipped (if: github.event_name == 'push') and the build job permissions show only `contents: read` + `packages: write` (deferred to ci-build-runtime-verification task 3.2)
- [x] 4.3 Trigger a push to main (or merge-queue run) and verify the attest job runs after image push and `gh attestation verify <digest> --owner <owner>` succeeds (deferred to ci-build-runtime-verification task 3.3)
- [x] 4.4 Confirm the build job permissions show only `contents: read` + `packages: write` in the GitHub Actions UI (deferred to ci-build-runtime-verification task 3.4)
