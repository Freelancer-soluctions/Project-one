# Spec - ci-stage7-rate-limit-burst-shape

## ADDED Requirements

### Requirement: Burst shape matches configured limit + margin in a few seconds from a single source

The rate-limit burst test MUST fire a burst of (configured rate limit + margin) requests within a short window (<= 10 s) from a single source (one IP/account), never request flooding, and MUST take the limit from a single source of truth (RATE_LIMIT env var fed by adjust-global-rate-limit via rate-limit-parity).

#### Scenario: Burst derived from configured limit

- WHEN the burst job runs
- THEN the request count equals RATE_LIMIT + RATE_LIMIT_MARGIN (default margin 2) and the duration is <= 10 s using constant-arrival-rate.

#### Scenario: Single source of truth for the limit

- WHEN staging and production rate-limit configs differ
- THEN rate-limit-parity.mjs fails the job (precondition) and the burst does not run.

### Requirement: 429 detection via own Counter, not http_req_failed

The burst test MUST count responses with status 429 in a dedicated rate_limit_429 Counter and assert count>=1 via a Threshold; it MUST NOT rely on http_req_failed.

#### Scenario: 429 counted

- WHEN the configured limit is exceeded
- THEN rate_limit_429 increments and the threshold passes (exit 0); otherwise the job fails (exit non-zero).

### Requirement: Burst test MODIFIES (does not reimplement) the existing test

This change modifies e2e/security/rate-limit-burst.js (already owned by ci-stage7-api-security-testing); it MUST NOT create a parallel test file.

#### Scenario: Single test file

- WHEN the change is applied
- THEN only e2e/security/rate-limit-burst.js is modified and no duplicate burst test exists.
