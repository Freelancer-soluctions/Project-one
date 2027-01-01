# Proposal

## Why

Stage 11 (MONITOR & CLEANUP) lacks a defined observability stack: metrics, logs and traces are not wired, and Prometheus retention defaults (15d) do not cover the 28-30 day SLO window, risking loss of burn-rate data before SLO compliance is established. This change establishes the foundation observability capability that all other Stage 11 monitoring changes (SLO, RUM, CloudWatch) depend on.

## What Changes

- Introduce OpenTelemetry instrumentation (metrics/logs/traces) across server and client.
- Deploy self-hosted Prometheus with `--storage.tsdb.retention.time >= 30d` and `retention.size` set to 80-85% of allocated disk as a safety net.
- Document Grafana Cloud Free alternative (10k series, 50GB logs/traces, 14d retention) with the constraint that free tier retention (14d) < SLO window (30d).
- Provide retention sizing formula: `seconds × samples/s × 1-2 bytes/sample`.
- Add Grafana dashboards and alerting baseline wired to Stage 8 `baseline.json` thresholds.
- Declare hosting choice (self-host vs Grafana Cloud Pro) as a pending decision gated on budget.

## Capabilities

### New Capabilities

- `cd-stage11-observability-stack`: OTel/Prometheus/Grafana metrics, logs and traces with retention sizing and hosting decision.

### Modified Capabilities

- (none)

## Impact

- Affected workflows: `.github/workflows/` (Stage 11 pipelines), `deploy.yml` (monitoring jobs).
- Affected scripts: `scripts/ci/` (aggregators).
- Affected docs: `docs/ci-cd/ci-cd-pipeline-empresarial.md` (§23.3 MONITORING box already updated), `docs/CONTEXT-CICD.md`.
- New dependency on Stage 8 `baseline.json` for thresholds.

## Non-goals

- No paid hosting (Grafana Cloud Pro) unless budget approved.
- No Anomaly Detection ML (de pago, fuera de alcance).
- No Threat Intelligence Feed (de pago, fuera de alcance).
- No CNAPP runtime (GuardDuty/Sysdig de pago).

## Riesgos

- Hosting decision unresolved: self-host cost (compute/disk) vs Grafana Cloud Free 14d constraint.
- Retention sizing must be validated against real sample rate in production.
- Precondiciones externas (AWS, BTF) pueden bloquear habilitacion.

## Dependencias

- Stage 8 `baseline.json` (thresholds).
- `ci-stage11-aggregator-topology` (pendiente) para enganche a `stage11-monitoring-complete`.

## Veredicto blocking/advisory

- **BLOCKING** desde dia 1: sin observabilidad no hay SLO/alertas/runtime security; fundamento de Stage 11.
