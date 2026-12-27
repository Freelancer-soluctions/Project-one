# Design

## Context

See proposal.md — Why. Stage 7 needs a Release Readiness Report that calculates the verdict (PASS/FAIL) based
on TESTING, SECURITY, and QUALITY results. It also produces evidence manifest (SHA-256), waiver register, and
consumes the Acceptance record from TESTING.

## Goals / Non-Goals

**Goals:**

- Implement `governance-release-readiness-report` job in Stage 7.
- Produce job summary (markdown) + readiness.json + evidence manifest (SHA-256) + waiver register as artifact.
- Consume Acceptance record from ci-stage7-acceptance-record (does not re-run UAT).
- Fail-closed: if any gate fails, FAIL. Job runs even when gates fail (if: always()).

**Non-Goals:**

- No signature of manifest (Stage 5/10) — tamper-evident via SHA-256 only.
- No evidence archive/retention (Stage 9/11) — artifact retention only.
- No change record/ticket linkage (Stage 9/10).
- No immutable releases (Stage 10).
- No dashboard/panel (replaced by generated report).

## Decisions

### Decision 1: Job summary + readiness.json + manifest + waiver (not external dashboard)

- **Choice:** Produce job summary (markdown, ≤1 MiB/step, ≤20 summaries/job) + readiness.json + evidence manifest (SHA-256) + waiver register in evidence artifact.
- **Rationale:** GitHub Actions job summary is built-in, no external tool needed. readiness.json provides machine-readable verdict. Manifest provides tamper-evident integrity (SHA-256, signing deferred to Stage 5/10). Waiver register captures accepted exceptions.
- **Alternative:** External dashboard (Grafana/Datadog) — rejected due to cost and complexity for this scope.

### Decision 2: Needs stage7-complete with if: always() (fail-closed)

- **Choice:** The readiness report job runs after `stage7-complete` with `if: always()` so it executes even when gates fail. It evaluates `needs.stage7-complete.result` to determine PASS/FAIL.
- **Rationale:** Without `if: always()`, GitHub skips the job when the aggregator fails — no FAIL verdict, no evidence. The whole point is to produce evidence of gate status, including failures.
- **Alternative:** needs individual category aggregators with always() — rejected (stage7-complete already aggregates all categories).

### Decision 3: SHA-256 of evidence files (tamper-evident, not immutable)

- **Choice:** Calculate SHA-256 of each evidence file in the manifest. Scope: readiness.json, job summary markdown, waiver register. Algorithm: sha256sum (hex encoding).
- **Rationale:** Self-calculated hashes provide tamper-evidence (detect modification) but not integrity against a tamperer (no signature). Signature deferred to Stage 5/10 via cosign (Rekor transparency log). Trust reduces to GitHub artifact storage for now.
- **Alternative:** Use GitHub's digest — rejected (not documented for integrity verification).

### Decision 4: Evidence artifact naming and retention

- **Choice:** Upload as `evidence-release-readiness-<run_id>` with `retention-days: 90` (consistent with acceptance-record artifact). Gather input files via `actions/download-artifact` with pattern matching.
- **Rationale:** 90-day retention matches the acceptance-record artifact and the evidence convention (Stage 9 makes durable copy before expiry).
- **Alternative:** 14/30-day tiers — rejected (release readiness is a governance artifact, needs longer retention).

### Decision 5: Waiver register data source

- **Choice:** Waivers are defined in a repo file `docs/quality/waivers.json` (or `.github/waivers.yml`) with schema: `{ id, type, description, owner, deadline, reason, created }`. The job reads this file and includes it in the evidence artifact. DAST findings and a11y fingerprints are referenced by their run ID.
- **Rationale:** Waivers require human judgment (owner, deadline, reason) that cannot be auto-derived from DAST/a11y output. A repo file provides version control and audit trail. DAST/a11y findings reference the waiver by ID.
- **Alternative:** GitHub issues as waiver source — rejected (harder to parse in CI, no structured schema).

### Decision 6: Workflow security conventions

- **Choice:** Follow house pattern: `step-security/harden-runner` (SHA-pinned), SHA-pinned actions, `persist-credentials: false`, least-privilege `permissions`, `timeout-minutes`.
- **Rationale:** All existing Stage 7 jobs follow this pattern (`deploy.yml:1968-1977`). Consistency required.
- **Alternative:** None — mandatory for all new jobs.

## Risks / Trade-offs

- [Risk] Report may be large → Mitigation: job summary ≤1 MiB/step, ≤20 summaries/job.
- [Risk] If a gate fails, report must reflect failure → Mitigation: fail-closed (if: always() + evaluates needs.\*.result).
- [Risk] QUALITY input (stage7-quality-complete) may not exist yet → Mitigation: report QUALITY section is conditional; if no quality results, mark as "NOT RUN" not FAIL.
- [Risk] Cloud posture (Prowler) is advisory in scheduled-security.yml, not in Stage 7 aggregator → Mitigation: report cloud posture section references scheduled run or marks as "ADVISORY".

## Migration Plan

1. Add `governance-release-readiness-report` job to Stage 7 workflow with needs: stage7-complete, if: always().
2. Implement verdict calculation (PASS if all gates pass, FAIL otherwise; evaluate needs.\*.result).
3. Produce job summary (markdown) + readiness.json + evidence manifest (SHA-256) + waiver register.
4. Upload as evidence artifact (retention-days: 90).
5. Consume Acceptance record from ci-stage7-acceptance-record (download artifact, read sign-off).
6. No database changes required.
