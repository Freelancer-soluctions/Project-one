# Design

## Context

See proposal.md — Why. Stage 7 needs a DAST Active Scan auth-aware (OWASP ZAP Automation Framework) against staging.

## Goals / Non-Goals

**Goals:**

- Implement `security-dast-active-scan` job in Stage 7 with mandatory limits, emergency cutoff, and auth.
- Host `stage7-security-complete` aggregator (strict, no skips).
- Produce scan result as artifact for Stage 9.

**Non-Goals:**

- No synthetic monitoring (change separado `ci-stage7-synthetic-monitoring`).
- No cloud posture scan (change separado `ci-stage7-cloud-posture-prowler`).
- No BOLA/BFLA dynamic testing (change separado `ci-stage7-api-security-testing`).
- No production scan (SOLO staging).

## Decisions

### Decision 1: ZAP Automation Framework (not Nuclei/Burp)

- **Choice:** Use OWASP ZAP Automation Framework (Docker image) for active scanning.
- **Rationale:** ZAP is the world's most widely used web app scanner. AF is "recommended for most non-trivial automation". Nuclei lacks documented auth. Burp Community doesn't include scanner.
- **Alternative:** Nuclei — rejected (no documented auth, high request volume). Burp — rejected (Community edition lacks scanner, ~$499/user/yr Professional).

### Decision 2: Mandatory limits (fail-closed)

- **Choice:** All scan limits (maxScanDurationInMins, maxRuleDurationInMins, threadPerHost, delayInMs) are mandatory. If any is left at default (unlimited), the job fails.
- **Rationale:** User requires blocking from day 1. Unlimited scan can degrade staging indefinitely.
- **Alternative:** Advisory limits — rejected per user requirement.

### Decision 3: Emergency cutoff via Monitor Job Test

- **Choice:** Use Monitor Job Test on stats.responseTime and stats.code (5xx) to terminate scan if staging degrades.
- **Rationale:** ZAP docs confirm Monitor Job Test runs while a job is running and fails if threshold exceeded. Requires in-memory statistics enabled.
- **Alternative:** Job timeout only — rejected because it doesn't detect degradation mid-scan.

### Decision 4: Auth via Automation Framework context

- **Choice:** Configure authentication context (form/JSON/script/browser-based) in the AF YAML.
- **Rationale:** ZAP AF supports multiple auth methods. Anonymous scan is not acceptable for auth-aware DAST.
- **Alternative:** Cookie/token injection — rejected due to fragility; AF context is the documented approach.

### Decision 5: Host of stage7-security-complete

- **Choice:** This change creates `stage7-security-complete` aggregator (strict, no skips) and adds it to `stage7-complete`.
- **Rationale:** DAST is the first SECURITY job in Stage 7; hosting the aggregator here ensures security gate is central.
- **Alternative:** Separate aggregator change — rejected due to overhead; e2e-regression hosts testing, this hosts security.

## Risks / Trade-offs

- [Risk] ZAP active scan can degrade staging → Mitigation: mandatory limits + Monitor Job Test cutoff.
- [Risk] No documented scan duration → Mitigation: calibrate with tope and job timeout on first run.
- [Risk] Auth may fail → Mitigation: fail-closed (scan doesn't proceed without auth).
- [Risk] In-memory statistics may not be enabled → Mitigation: verify in first run; task to enable.

## Migration Plan

1. Create ZAP Automation Framework YAML config (`zap-af.yaml`) with auth, limits, and Monitor Job Test.
2. Add `security-dast-active-scan` job to Stage 7 workflow.
3. Create `stage7-security-complete` aggregator (strict, no skips).
4. Register mode `stage7-security` in `stage-aggregator-verdict.mjs` with tests.
5. Add `stage7-security-complete` to `stage7-complete` needs.
6. No database changes required.
