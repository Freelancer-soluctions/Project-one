# Design

## Context

See proposal.md — Why. Stage 7 needs API Security Testing (BOLA/BFLA dynamic + rate-limit burst) that
materializes the `ci-security-functional` requirement "BOLA dinámico → Stage 7".

## Goals / Non-Goals

**Goals:**

- Implement `security-api-authz-ab` job: BOLA/BFLA tests with accounts A/B against staging.
- Implement `security-api-rate-limit-burst` job: k6 burst test on sensitive endpoints.
- Precondition: rate-limit config parity (staging = production).
- Produce results as artifact for Stage 9.

**Non-Goals:**

- No DAST Active Scan (separate change `ci-stage7-dast-active-scan`).
- No cloud posture scan (separate change `ci-stage7-cloud-posture-prowler`).
- No 42Crunch (no commercial free plan).
- No synthetic monitoring (separate change `ci-stage7-synthetic-monitoring`).

## Decisions

### Decision 1: Custom k6 Counter + Threshold (not http_req_failed)

- **Choice:** Use a custom k6 Counter that counts 429 responses, with a Threshold (count>=1) to fail if no 429.
- **Rationale:** k6 docs define `http_req_failed` as "rate of failed requests according to setResponseCallback" —
  it does NOT guarantee 429 is counted. Custom Counter is deterministic.
- **Alternative:** Use http_req_failed — rejected because k6 docs don't guarantee 429 counts as failure.

### Decision 2: Rate-limit config parity as precondition

- **Choice:** Before running the burst test, verify staging and production rate-limit configs match. If they differ, fail.
- **Rationale:** OWASP API4:2023 recommends tuned rate limits. Testing against different configs gives false results.
- **Alternative:** Skip parity check — rejected because it would produce meaningless test results.

### Decision 3: Isolated account and IP, run last

- **Choice:** Use a dedicated account/IP for the burst test, executed at the final step of the stage.
- **Rationale:** Prevents interference with other tests and staging users. Rate-limit burst can trigger lockouts.
- **Alternative:** Shared account — rejected due to risk of lockout affecting other tests.

### Decision 4: BOLA/BFLA with Stage 4 authorization matrix

- **Choice:** Reuse the authorization matrix from Stage 4 (role × endpoint × code, permitted AND denied).
- **Rationale:** The matrix already defines expected behavior. Reusing ensures consistency.
- **Alternative:** New matrix — rejected due to duplication and inconsistency risk.

## Risks / Trade-offs

- [Risk] Tests A/B may be flaky if accounts not configured → Mitigation: fail-closed (no accounts = fail).
- [Risk] Rate-limit burst may affect staging → Mitigation: isolated account/IP, run last.
- [Risk] Config parity may fail due to environment differences → Mitigation: fail-closed (meaningful only if configs match).

## Migration Plan

1. Create BOLA/BFLA test scripts in `e2e/` using accounts A/B from Stage 4 matrix.
2. Create k6 burst test script with Counter + Threshold.
3. Add `security-api-authz-ab` and `security-api-rate-limit-burst` jobs to Stage 7 workflow.
4. Add both jobs to `stage7-security-complete` aggregator needs.
5. No database changes required.
