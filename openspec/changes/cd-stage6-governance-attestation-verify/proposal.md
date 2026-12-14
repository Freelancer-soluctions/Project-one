# Change: cd-stage6-governance-attestation-verify

## Why

Stage 6 GOVERNANCE requires a strict pre-deploy gate that verifies the artifact attestation with `gh attestation verify` using `--repo` (not `--owner`), `--signer-workflow` (exact Stage 5 workflow), `--source-ref`, and `--deny-self-hosted-runners`. The existing verification in `deploy.yml` uses `--owner` (laxer: any workflow in the org). Without this strict gate, an image attested by a different workflow or a self-hosted runner could pass verification.

## What Changes

- Create mode `stage6-governance` in `scripts/ci/stage-aggregator-verdict.mjs` (strict: no skips authorized, like `ci-complete`/`build-quality`).
- Extract verification logic into `scripts/ci/attestation-verify.mjs` (+ tests) following repo pattern.
- Implement 3 executions: provenance (default), SBOM SPDX (`--predicate-type https://spdx.dev/Document/v2.3`), SBOM CycloneDX (`--predicate-type https://cyclonedx.org/bom/v1`).
- Add job `attestation-verify` in `deploy.yml` (permissions: `packages: read`, `contents: read`).
- Create aggregator `stage6-governance-complete` (`if: always()`, `needs: [attestation-verify]`, mode `stage6-governance`).
- Cable `stage6-governance-complete` into `deploy-staging` `needs` (alongside `stage6-testing-complete` and `stage6-security-complete`).
- Deliver the verified digest to DEPLOY (already done by C2 `deploy-by-digest`: `ecr-push.outputs.digest`).

## Non-Goals (scope boundary)

- No re-implement attestation (→ Stage 5 `build.yml` job `attest`).
- No verify with `--owner` (that already exists in transfer-gate and pre-apply; this gate uses `--repo` + `--signer-workflow`).
- No can-i-deploy/record-deployment (→ G2 `cd-stage6-governance-pact-gates`).
- No GitHub Deployment object (→ G3 `cd-stage6-governance-deployment-registration`).

## Impact

- Affected specs: none (`skip_specs: true` — operational change; contract lives in `docs/ci-cd/stage-6-deploy-staging-adjusted.md`)
- Affected code: `.github/workflows/deploy.yml`, `scripts/ci/attestation-verify.mjs`, `scripts/ci/attestation-verify.test.mjs`, `scripts/ci/stage-aggregator-verdict.mjs`, `scripts/ci/stage-aggregator-verdict.test.mjs`
- Esfuerzo: **M** (medium)
- Bloqueante para: G2, G3 (the aggregator must exist)

## Dependencies

- C1 (`cd-stage6-pipeline-activation`) — workflow enabled + OIDC.
- C2 (`cd-stage6-deploy-by-digest`) — digest for verification (`ecr-push.outputs.digest`).
- Stage 5: attestations published in GHCR (provenance + SBOM) for the digest.
- `cd-stage6-deployment-smoke` (C9) — `stage6-testing-complete` aggregator must exist.
- `cd-stage6-security-iac-plan-scan` (S1) — `stage6-security-complete` aggregator must exist.

## Risks

- Double ownership if re-implemented (mitigate: only cable, don't reimplement).
- Status check between workflows may be fragile (mitigate with GitHub Checks API lookup by commit SHA).
- Prerequisite ordering: Stage 5 attestations must be published before this gate runs.
- Conditional availability: attestation verification depends on repo visibility (public all plans, private requires GitHub Enterprise Cloud). If unavailable, "rama B" of Stage 5 applies.

## Decisions

- **Verification mechanism:** GitHub Checks API lookup by commit SHA (preferred). Handle "no attestation found" as fail-closed with clear message.
- **`--owner` vs `--repo`:** `--repo` (not `--owner`) + `--signer-workflow` for exact workflow pinning.
- **Predicate types:** One execution per type: provenance (default), SPDX SBOM, CycloneDX SBOM.
- **Ruleset binding:** `stage6-governance-complete` bound to ruleset 21227644 as required check (manual owner action).
- **Ownership contract:** G1 owns mode `stage6-governance` and the initial `stage6-governance-complete` aggregator (`needs: [attestation-verify]`). G2 and G3 only append to `needs`.
- **Precondition:** Attestation verification requires repo public or GitHub Enterprise Cloud. If unavailable, gate is not applicable (rama B of Stage 5).

## Blocking from day 1

- `attestation-verify` fail-closed: if any execution fails, the job fails.
- Aggregator `stage6-governance-complete` strict (no skips authorized).
- Negative tests: wrong signer-workflow, self-hosted runner, missing SBOM → fail.
- Ruleset binding: `stage6-governance-complete` → ruleset 21227644 (manual owner action).
