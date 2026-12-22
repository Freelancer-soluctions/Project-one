# Proposal

## Why

Stage 11 needs business KPI monitoring (process health counters from the ERP app, no PII), excluding marked smoke traffic.

## What Changes

- Define ERP process-health KPIs (counters, no personal data).
- Exclude smoke-marked traffic from KPIs.
- Dashboard/reporting only (advisory).

## Capabilities

### New Capabilities

- `ci-stage11-business-kpi-monitoring`: Business KPI monitoring (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected code: apps (counters), dashboards.
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Conversion/revenue/adoption KPIs (no aplican a ERP).
- Paid BI tools.

## Riesgos

- Counter cardinality could explode; keep labels minimal.

## Dependencias

- `cd-stage11-observability-stack`.

## Veredicto blocking/advisory

- **ADVISORY**: dashboard/reporting only; job must run and notify on failure.
