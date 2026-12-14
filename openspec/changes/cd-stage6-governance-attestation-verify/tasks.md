# Change: cd-stage6-governance-attestation-verify

## Tasks

### 1. Aggregator mode

- [ ] 1.1 Create mode `stage6-governance` in `scripts/ci/stage-aggregator-verdict.mjs` (strict: no skips authorized, like `ci-complete`/`build-quality`) + extend `stage-aggregator-verdict.test.mjs`.
- [ ] 1.2 Run `openspec validate cd-stage6-governance-attestation-verify --strict` and confirm no errors.

### 2. Attestation verify job

- [ ] 2.1 Extract verification logic into `scripts/ci/attestation-verify.mjs` (+ tests) following repo pattern (logic in module, workflow invokes CLI with JSON).
- [ ] 2.2 Implement 3 executions: provenance (default, no `--predicate-type`), SPDX SBOM (`--predicate-type https://spdx.dev/Document/v2.3`), CycloneDX SBOM (`--predicate-type https://cyclonedx.org/bom/v1`).
- [ ] 2.3 Add job `attestation-verify` in `deploy.yml` (permissions: `packages: read`, `contents: read`).
- [ ] 2.4 Create aggregator `stage6-governance-complete` (`if: always()`, `needs: [attestation-verify]`, mode `stage6-governance`).
- [ ] 2.5 Cable `stage6-governance-complete` into `deploy-staging` `needs` (alongside `stage6-testing-complete` and `stage6-security-complete`).
- [ ] 2.6 Negative tests: wrong signer-workflow, self-hosted runner, missing SBOM → fail.

### 3. Prerequisites & ruleset binding

- [ ] 3.1 Document: Stage 5 attestations must be published (provenance + SBOM) for the digest.
- [ ] 3.2 Document: `--repo` (not `--owner`), `--signer-workflow` = build.yml, `--source-ref` = refs/heads/main, `--deny-self-hosted-runners`.
- [ ] 3.3 Document ruleset binding: `stage6-governance-complete` → ruleset 21227644 (manual owner action).

### 4. Documentación

- [ ] 4.1 Update `docs/ci-cd/stage-6-deploy-staging-adjusted.md` with governance section.
- [ ] 4.2 Verify consistency with `docs/ci-cd/ci-cd-pipeline-empresarial.md` Stage 6 GOVERNANCE box.

### 5. Verificación

- [ ] 5.1 (dedupe) Validation already covered by task 1.2; this slot now tracks the ruleset-binding follow-up (manual owner action).
- [ ] 5.2 Run unit tests for `attestation-verify.mjs` and confirm green.
- [ ] 5.3 Run `deploy.yml` end-to-end (staging) and confirm attestation verify gate passes.
