# Design

## Context

See proposal.md — Why. ERP process-health counters only (no conversion/revenue/adoption KPIs).

## Goals / Non-Goals

**Goals:** Process-health KPI dashboards excluding smoke traffic.

**Non-Goals:** Paid BI; conversion/revenue/adoption KPIs.

## Decisions

- **ADR-001:** Counters only, minimal labels to avoid cardinality explosion.
- **ADR-002:** Smoke exclusion via marker (consistent with SLO).

### KPI set (ERP process-health)

| Counter                       | Labels | Description         |
| ----------------------------- | ------ | ------------------- |
| erp_orders_created_total      | module | Orders created      |
| erp_inventory_movements_total | type   | Inventory movements |
| erp_users_active_total        | role   | Active users        |
| erp_errors_total              | module | Application errors  |

## Risks / Trade-offs

- [Cardinality] → keep labels minimal.

## Migration Plan

1. Add counters in app; verify in staging.
2. Promote dashboards.

## Open Questions

- (none)

## Agregador

- Member of: `stage11-monitoring` (sub) / `stage11-complete` (root) via `ci-stage11-aggregator-topology`.
- Veredicto: ver proposal.md.
