# Design

## Context

See proposal.md — Why. Stage 7 needs a cloud posture scan (Prowler) against the AWS account. Advisory
(no blocking) until baseline is clean and IAM role is provisioned.

## Goals / Non-Goals

**Goals:**

- Implement `security-cloud-posture-prowler` job (Prowler against AWS account).
- Configure OIDC role assumption with External ID.
- Produce report as artifact for Stage 9.
- Document escalation path to blocking.

**Non-Goals:**

- No DAST Active Scan (separate change `ci-stage7-dast-active-scan`).
- No BOLA/BFLA dynamic testing (separate change `ci-stage7-api-security-testing`).
- No CNAPP runtime posture (moved to Stage 11).
- No blocking (advisory until baseline clean + IAM role provisioned).

## Decisions

### Decision 1: Prowler CLI (not ScoutSuite/CNAPP)

- **Choice:** Use Prowler (Apache-2.0, CLI: `prowler aws`).
- **Rationale:** ScoutSuite is stale (last release 5.14.0, May 2024). CNAPP (Prisma/Wiz) requires paid credits. Prowler is the world's most widely used open-source cloud security platform.
- **Alternative:** ScoutSuite — rejected (redundant, stale). CNAPP — rejected (paid, no free tier).

### Decision 2: Advisory (not blocking)

- **Choice:** Run with `-z` (ignore exit code 3) or `continue-on-error: true`.
- **Rationale:** Prowler docs recommend continue-on-error in CI. Baseline unknown (EKS managed = K8s checks may fail by design). IAM role not provisioned yet.
- **Alternative:** Blocking from day 1 — rejected (would be permanent red until baseline clean).

### Decision 3: Outside aggregator (separate workflow)

- **Choice:** Prowler runs in `scheduled-security.yml` (cron + IaC trigger), NOT in `stage7-security-complete`.
- **Rationale:** Cross-workflow `needs` is impossible in GitHub Actions. Prowler produces an artifact that Stage 9 consumes directly. Keeping it outside the aggregator avoids the cross-workflow dependency.
- **Alternative:** Job in deploy.yml with `if: IaC-change` — rejected because cron-triggered scans would re-run the entire deploy pipeline.

### Decision 4: Report as artifact (not SARIF to Code Scanning)

- **Choice:** Upload report as workflow artifact (-M csv,html -o).
- **Rationale:** Code Scanning SARIF requires GitHub Code Security license (private repos). Artifact avoids license dependency.
- **Alternative:** SARIF upload — rejected (requires paid license for private repos).

## Risks / Trade-offs

- [Risk] IAM role not provisioned (Phase 2 skipped) → Mitigation: blocked until provisioned.
- [Risk] Baseline unknown (EKS managed) → Mitigation: advisory, escalate to blocking after 2-4 weeks clean.
- [Risk] prowler-additions-policy.json not reviewed → Mitigation: read JSON before adopting.

## Migration Plan

1. Provision IAM role ProwlerScan (SecurityAudit + ViewOnlyAccess + prowler-additions-policy.json) via OIDC with External ID.
2. Create `security-cloud-posture-prowler` job in scheduled workflow (cron + IaC trigger).
3. Configure Prowler with --services to limit scope.
4. Upload report as artifact.
5. No aggregator registration needed (Prowler is outside `stage7-security-complete` — runs in `scheduled-security.yml`).
6. No database changes required.
