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

## Resultados de implementación (2026-12-21)

- ADR-001: SLO 99.9% con ventana de 28 días (4 semanas), owner `platform-team`, SLI de availability y latencia p95 con umbral del baseline Stage 8 (500ms).
- Reglas de burn-rate añadidas en `deploy/observability/alert-rules.yml` (grupo `stage11-slo`): 14.4× (1h/5m, 2%, page), 6× (6h/30m, 5%, page), 1× (3d/6h, 10%, ticket).
- ADR-002: exclusión por header/User-Agent con `traffic_marker` (`user|smoke|load|pentest`) en métricas HTTP y PromQL `traffic_marker="user"`; smoke reutiliza `X-Smoke-Prod` / `project-one-smoke-prod/1.0` de Stage 10; load/pentest con marcadores propios.
- ADR-003: `slo-error-budget.mjs budget-state` escribe el artifact `stage11-error-budget-state`; el gate Stage 9 (fase A, sección `codeFreeze`) lo consume vía `--error-budget-state` / `STAGE9_ERROR_BUDGET_STATE_PATH`: freeze si consumo >100% salvo P0/security y postmortem obligatorio si un incidente >20% del budget.
- Guía low-traffic por servicio (`api`, `web`) con conteos absolutos y ventanas 6h/3d.
- Job `cd-stage11-slo-error-budget` en deploy.yml (miembro de `stage11-monitoring`/`stage11-complete`); evidencia 90 días.
- Validación local con carga sintética (3 alertas disparan) y fixture de budget-state; ejecución real en Prometheus/staging pendiente/unverified (sin cluster ni carga real).
