# Design

## Context

See proposal.md — Why. Falco is the only zero-cost runtime security option.

## Goals / Non-Goals

**Goals:** Falco modern eBPF + caps + BTF gate + alert routing.

**Non-Goals:** GuardDuty/Sysdig (paid); legacy kernel module driver.

## Decisions

- **ADR-001:** Modern eBPF driver only (≥5.8 + BTF); legacy module not viable on Fargate.
- **ADR-002:** Conditional skip via BTF_AVAILABLE flag (Stage 8 pattern).

## Risks / Trade-offs

- [Fargate BTF absent] → conditional skip; document.
- [Plataforma ECS Fargate no soporta eBPF/caps] → si no hay EKS/EC2 node group, Falco no puede desplegarse; reclasificar a conditional-ADVISORY con regla N/A explícita.
- [Noisy rules] → tuning phase before production.

## Migration Plan

1. Verify BTF on a real node.
2. Deploy in staging, tune rules.
3. Promote to production.

## Open Questions

- Fargate BTF availability (verify on real node).
- Decisión de plataforma: ¿adoptar EKS/EC2 node group para Falco o declarar N/A en ECS Fargate? (P0)

## Agregador

- Member of: `stage11-monitoring` (sub) / `stage11-complete` (root) via `ci-stage11-aggregator-topology`.
- Veredicto: ver proposal.md.
