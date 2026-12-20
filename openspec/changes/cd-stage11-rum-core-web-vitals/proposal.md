# Proposal

## Why

Stage 11 needs field Core Web Vitals (RUM) for the frontend (conditional on FRONTEND_ENABLED), using Grafana Faro (web-vitals) free tier (50k sessions) with privacy defaults (no PII, no cookies).

## What Changes

- Integrate web-vitals library reporting to Grafana Faro (or own endpoint).
- Conditional activation on FRONTEND_ENABLED; skip if no frontend.
- Privacy: no PII by default, no cookies, consent required if user meta added.
- Document RUM free-tier quotas (unverified for Grafana Cloud RUM).

## Capabilities

### New Capabilities

- `cd-stage11-rum-core-web-vitals`: RUM Core Web Vitals for frontend (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected code: apps/client (web-vitals integration).
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Paid RUM beyond free tier.
- Backend RUM.

## Riesgos

- Free-tier quotas unverified; may require adjustment.
- Consent requirements if user meta added.

## Dependencias

- `cd-stage11-observability-stack` (Grafana Faro backend).
- `FRONTEND_ENABLED` flag.
- `ci-stage11-aggregator-topology` (FRONTEND_ENABLED skip registration).

## Veredicto blocking/advisory

- **BLOCKING** desde día 1 (cond. skip si no hay frontend): RUM es señal de calidad de producción.
