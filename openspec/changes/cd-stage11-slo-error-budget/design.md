# Design

## Context

See proposal.md — Why. Depends on `cd-stage11-observability-stack` for metrics. Thresholds from Stage 8 `baseline.json`.

## Goals / Non-Goals

**Goals:** Multi-window burn-rate alerts + error-budget freeze gate + traffic exclusion.

**Non-Goals:** Paid APM; anomaly detection.

## Decisions

- **ADR-001:** Use SRE Workbook 99.9% table (14.4×/6×/1×) — industry standard, defensible.
- **ADR-002:** Traffic exclusion via header/User-Agent marker (consistent with Stage 10 production smoke).
- **ADR-003:** Code Freeze Check (Stage 9) consumes budget state as a gate. Data path: this change writes a budget-state artifact; Stage 9 gate reads it at gate time. Load/pentest markers are produced by their respective Stage 7/8 changes.

## Risks / Trade-offs

- [Low-traffic noise] → absolute counts + longer windows.
- [Baseline drift] → re-baseline quarterly with production data.

## Migration Plan

1. Deploy alerts in staging, validate with synthetic load.
2. Promote to production with rollback = disable alert rules.

## Open Questions

- Low-traffic per-service thresholds (deferred, documented per service).

## Agregador

- Member of: `stage11-monitoring` (sub) / `stage11-complete` (root) via `ci-stage11-aggregator-topology`.
- Veredicto: ver proposal.md.
