# Design: cd-stage6-governance-attestation-verify

## ADR-1: `--repo` not `--owner`

**Decision:** Use `gh attestation verify --repo <ORG>/<REPO>` (not `--owner`) plus `--signer-workflow`, `--source-ref`, and `--deny-self-hosted-runners`.

**Rationale:** `--owner` is laxer (any workflow in the org). `--repo` + `--signer-workflow` pins the exact Stage 5 workflow. `--owner` and `--repo` are mutually exclusive per the gh manual.

## ADR-2: One execution per predicate type

**Decision:** Three executions: provenance (default), SBOM SPDX (`--predicate-type https://spdx.dev/Document/v2.3`), SBOM CycloneDX (`--predicate-type https://cyclonedx.org/bom/v1`).

**Rationale:** Each predicate type is a distinct attestation. A single `gh attestation verify` call covers only one type. All three must pass (fail-closed).

## ADR-3: Verification via GitHub Checks API lookup

**Decision:** Look up the attestation verification result via GitHub Checks API by commit SHA (preferred). Handle "no attestation found" as fail-closed with a clear message.

**Rationale:** Status check between workflows can be fragile. Checks API lookup by SHA avoids `workflow_run` timing issues. Fallback: fail-closed with clear message if scan not found.

## ADR-4: Ownership contract (G1 owns mode + aggregator)

**Decision:** G1 owns mode `stage6-governance` and the initial `stage6-governance-complete` aggregator (`needs: [attestation-verify]`). G2 and G3 only append to `needs`.

**Rationale:** Single owner prevents double-handoff. G2 appends `contract-can-i-deploy` conditionally (precondition met); G3 is advisory (not wired).

## ADR-5: Precondition (repo visibility)

**Decision:** Attestation verification requires repo public or GitHub Enterprise Cloud. If unavailable, gate is not applicable (rama B of Stage 5).

**Rationale:** `gh attestation verify` against GHCR requires the repo to be public or on GHE Cloud for private repos. Private + Free → rama B (cosign keyless or own key).

## Threat Model

| Threat                         | Mitigation                            |
| ------------------------------ | ------------------------------------- |
| Wrong signer-workflow passes   | `--signer-workflow` exact pin         |
| Self-hosted runner attestation | `--deny-self-hosted-runners`          |
| Missing SBOM attestation       | Fail-closed on missing predicate type |
| Repo visibility unavailable    | Rama B (cosign keyless/own key)       |

## Rollback Plan

- Remove the `attestation-verify` job from deploy.yml; aggregator reverts to no-op.
- No data loss (verification gate only).
