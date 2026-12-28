# Design

## Context

See proposal.md — Why. Stage 7 needs synthetic monitoring scripts that reuse @smoke tests, with a frequency
dimensioned to the CI budget. The schedule block is active (6 h cron) but the job is gated on
`vars.SYNTHETIC_MONITORING_ENABLED == 'true'`; production runs start only when the env var is set (Stage 11).

## Goals / Non-Goals

**Goals:**

- Implement scheduled workflow of Playwright @smoke against production.
- Define frequency policy (every 6h, not every hour).
- Validate scaffolding and scripts in Stage 7 (blocking).
- Document Checkly/Datadog decisions.

**Non-Goals:**

- No production activation (Stage 11).
- No Checkly integration (decision: not for production).
- No Datadog Synthetics (no budget).

## Decisions

### Decision 1: Playwright scheduled workflow (created but disabled)

- **Choice:** Create `.github/workflows/synthetic-monitoring.yml` with the `schedule` block active (6 h cron) and gate `if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'`. Production runs start only when the env var is set (Stage 11).
- **Rationale:** Checkly Hobby not viable for production; Datadog Synthetics too expensive. Playwright is already
  the E2E framework. Creating but disabling allows validation without production impact.
- **Alternative:** Checkly/Datadog — rejected due to cost and terms.

### Decision 2: 6-hour frequency

- **Choice:** Run every 6 hours (4 runs/day, ~120 runs/month, ~600 min/month).
- **Rationale:** Each run takes ~5 min. Every hour would be 3.600 min/month, exceeding the 2.000 min budget.
- **Alternative:** Every hour — rejected due to budget exhaustion.

### Decision 3: Blocking validation in Stage 7

- **Choice:** The `monitoring-synthetic-probe` job validates scripts and frequency in Stage 7 (blocking).
- **Rationale:** User requires blocking from day 1. Production activation is Stage 11.
- **Alternative:** Advisory — rejected per user requirement.

## Risks / Trade-offs

- [Risk] Synthetic monitoring against production may affect real data → Mitigation: @smoke tests only (critical
  flows, no data mutations).
- [Risk] Frequency may need adjustment → Mitigation: review after first week of usage.

## Migration Plan

1. Create `.github/workflows/synthetic-monitoring.yml` with schedule COMMENTED and gate `if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'`.
2. Configure `--grep @smoke` against production URL.
3. Add `monitoring-synthetic-probe` job to Stage 7 workflow (validation only, blocking).
4. Aggregators created by host `ci-stage7-e2e-regression` (tasks 3.1-3.2) — no local task needed.
5. Document Stage 11 activation steps: uncomment schedule, set env var.
