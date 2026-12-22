# Design

## Context

See proposal.md — Why. Falco is the only zero-cost runtime security option.

## Goals / Non-Goals

**Goals:** Falco modern eBPF + caps + BTF gate + alert routing.

**Non-Goals:** GuardDuty/Sysdig (paid); legacy kernel module driver.

## Decisions

- **ADR-001:** Modern eBPF driver only (≥5.8 + BTF); legacy module not viable on Fargate.
- **ADR-002:** Conditional skip via BTF_AVAILABLE flag (Stage 8 pattern).
- **ADR-003 (spike task 1.1):** The current platform is **ECS Fargate**
  (`infrastructure/modules/ecs`, `launch_type = "FARGATE"`, no EKS/EC2 nodes).
  Fargate does not expose the host kernel, BTF or capabilities, so Falco
  modern eBPF cannot run there. **N/A rule:** «ECS Fargate does not expose the
  host kernel, BTF or capabilities: Falco modern eBPF runtime monitoring is
  N/A on the current platform (conditional-ADVISORY).» The change is
  reclassified from BLOCKING to **conditional-ADVISORY** with this explicit
  N/A rule; deployment assets are prepared for a future EKS/EC2 node group.
- **ADR-004 (task 1.5):** Falco alerts route to the **RESPONSE** channel via
  Falcosidekick AWS SNS to `project-one-{environment}-alerts` (owned by
  `cd-stage11-incident-response-alerting`) with runbook
  `docs/runbooks/incidents/falco.md` (SEV1).

## Task Results

- **1.2 BTF verification (bpftool):** requires a real EKS/EC2 node. On ECS
  Fargate there is no node access, so the result is **not run** on a real node
  (`status: unverified-pending-real-node`, `result: not-run-on-fargate`). The
  gate script `deploy/security/falco/check-btf.sh` checks
  `/sys/kernel/btf/vmlinux` and `bpftool feature probe kernel` (BTF + ring
  buffer) and prints `FALCO_BTF_AVAILABLE=true|false`.
- **1.3 Deployment:** `deploy/security/falco/falco-values.yaml` defines the
  DaemonSet with `driver.kind: modern_ebpf`, least-privileged context and
  capabilities `BPF`, `PERFMON`, `SYS_RESOURCE`, `SYS_PTRACE`
  (CAP_SYS_BPF, CAP_SYS_PERFMON, CAP_SYS_RESOURCE, CAP_SYS_PTRACE). Status:
  `prepared-not-applied` (no EKS/EC2 cluster).
- **1.4 Tuning:** `falco.priority: notice` plus `customRules` overrides for the
  noisy rules; alert volume policy `maxAlertsPerHour: 60` (rate limit
  10/min, burst 30). Alert volume is **unverified** in a live cluster
  (`unverified-pending-live-cluster`).
- **1.5 Routing:** Falcosidekick SNS → RESPONSE channel (ADR-004).

## Risks / Trade-offs

- [Fargate BTF absent] → conditional skip; document. On ECS Fargate the whole
  eBPF control is N/A (conditional-ADVISORY).
- [Plataforma ECS Fargate no soporta eBPF/caps] → no EKS/EC2 node group; Falco
  cannot be deployed; reclassified to conditional-ADVISORY with explicit N/A
  rule (ADR-003).
- [Noisy rules] → tuning phase before production; alert volume must be
  re-checked on a live cluster before activation.

## Migration Plan

1. Verify BTF on a real node (`deploy/security/falco/check-btf.sh`); set
   `vars.BTF_AVAILABLE=true` only if it passes.
2. Deploy in EKS/EC2 staging with `falco-values.yaml` (envsubst for SNS),
   tune rules and verify alert volume.
3. Promote to production.

## Open Questions

- Fargate BTF availability: N/A (Fargate has no host access); pending real
  node check on EKS/EC2.
- Decisión de plataforma: **resuelta** — ECS Fargate → N/A con regla explícita
  y conditional-ADVISORY (ADR-003). Adoptar EKS/EC2 node group solo si se
  necesita Falco; entonces ejecutar task 1.2 en nodo real.

## Agregador

- Member of: `stage11-monitoring` (sub) / `stage11-complete` (root) via `ci-stage11-aggregator-topology`.
- Conditional skip: `BTF_AVAILABLE != 'true'`.
- Veredicto: conditional-ADVISORY (N/A en ECS Fargate).
