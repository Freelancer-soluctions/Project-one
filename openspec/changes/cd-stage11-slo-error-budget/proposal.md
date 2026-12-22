# Proposal

## Why

Stage 11 needs SLO monitoring with multi-window/multi-burn-rate alerts (SRE Workbook, 99.9%) and an error-budget policy that freezes changes when the budget is exhausted, excluding smoke/load/pentest traffic from the SLI. Without this, regressions ship without a quantitative safety net.

## What Changes

- Define SLI (latency + availability from ALB/Prometheus), SLO target (99.9%), window (28-30d), owner.
- Implement multi-window/multi-burn-rate alerts: 14.4× (1h/5m, 2%), 6× (6h/30m, 5%), 1× (3d/6h, 10% ticket).
- Error budget policy: freeze all changes except P0/security until back within SLO; postmortem if single incident >20% of budget.
- Exclude smoke/load/pentest traffic (marked) from SLI and error budget.
- Low-traffic guidance: supplement burn-rate with absolute error counts.

## Capabilities

### New Capabilities

- `cd-stage11-slo-error-budget`: SLO monitoring + error budget policy for Stage 11.

### Modified Capabilities

- `ci-governance-gate` (Stage 9): Code Freeze Check consumes error-budget state (data path: budget-state artifact written by this change, read at gate time).

## Impact

- Affected workflows: deploy.yml (alerting jobs), Stage 9 Code Freeze Check (consumes budget state).
- Affected scripts: scripts/ci/ (aggregators).
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- No paid observability hosting.
- No anomaly detection ML.

## Riesgos

- Low-traffic services produce noisy burn-rate alerts; mitigation: absolute counts + longer windows.
- Thresholds depend on Stage 8 baseline.json; must be validated with production data.

## Dependencias

- `cd-stage11-observability-stack` (foundation).
- Stage 8 `baseline.json`.

## Veredicto blocking/advisory

- **BLOCKING** desde día 1: sin SLO/alertas no hay safety net cuantitativo para releases.
