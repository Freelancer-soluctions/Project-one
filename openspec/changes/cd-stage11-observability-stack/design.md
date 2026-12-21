# Design

## Context

See proposal.md — Why. Stage 11 MONITORING box (§23.3) defines the scope. Prometheus defaults (15d) are insufficient for the 28-30d SLO window. Hosting decision (self-host vs Grafana Cloud Free/Pro) is pending budget.

## Goals / Non-Goals

**Goals:**

- Wire OTel metrics/logs/traces for server + client.
- Configure Prometheus retention.time >= 30d and retention.size as safety net.
- Provide Grafana dashboards and alerting baseline.
- Document hosting decision and sizing formula.

**Non-Goals:**

- Paid hosting (Grafana Cloud Pro) without budget approval.
- Anomaly Detection ML, Threat Intel, GuardDuty/Sysdig (de pago).

## Decisions

- **Hosting decision (2026-12-21): self-host (ADR-002/ADR-004).** Se registra self-host en ECS Fargate con EFS para el TSDB de Prometheus (EC2 si se requiere mayor IOPS) para garantizar retención de 30d sin coste de licencia. Grafana Cloud Free (10 000 series, 50 GB logs/traces) retiene 14d: la restricción **14d < 30d SLO window** lo descalifica salvo que la ventana SLO se acorte a <= 14d. Grafana Cloud Pro ($19/mes) queda diferido pendiente de presupuesto (`deferred-pending-budget`).
- **ADR-001: Retention time over size-only.** Set `retention.time=30d` (>= SLO window) and `retention.size=80-85% disk` as safety net. Rationale: size-only would evict data under burst ingestion before the SLO window closes.
- **ADR-004: Compute target for self-hosted stack.** Desplegar Prometheus+Grafana+OTel collector en ECS Fargate (servicio dedicado) con EFS para TSDB, o EC2 si se requiere mayor IOPS; documentar sizing. (Reemplaza la referencia a managed node groups, inexistente en el repo.)
- **ADR-002: Self-host first, Grafana Cloud Free as fallback.** Self-host guarantees 30d retention at zero cost (ops cost). Grafana Cloud Free (14d) only if SLO window shortened to 14d. Alternative (Grafana Cloud Pro $19/mo) deferred pending budget.
- **ADR-003: OTel as vendor-neutral instrumentation.** Allows switching backends without code changes.

## Risks / Trade-offs

- [Self-host ops burden] → mitigate with managed node groups / documented runbook.
- [Disk sizing error] → retention.size as safety net + monitoring of disk usage.
- [Grafana Cloud Free 14d constraint] → document and require decision before activation.

## Migration Plan

1. Provision Prometheus with retention flags in staging.
2. Validate burn-rate windows resolve.
3. Promote to production with rollback = revert retention flags.

## Open Questions

- Presupuesto para Grafana Cloud Pro (la decisión registrada por defecto es self-host; revisar solo si se aprueba presupuesto).

## Agregador

- Member of: `stage11-monitoring` (sub) / `stage11-complete` (root) via `ci-stage11-aggregator-topology`.
- Veredicto: ver proposal.md.
