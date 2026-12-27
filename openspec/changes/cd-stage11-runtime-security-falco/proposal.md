# Proposal

## Why

Stage 11 requires runtime security monitoring. Falco (modern eBPF) is the only zero-cost option; GuardDuty/Sysdig are paid. Falco needs kernel ≥5.8 with BTF and specific capabilities; viability on Fargate is unverified.

## What Changes

- Deploy Falco with modern eBPF driver (kernel ≥5.8, BTF + ring buffer).
- Require capabilities: CAP_SYS_BPF, CAP_SYS_PERFMON, CAP_SYS_RESOURCE, CAP_SYS_PTRACE.
- Verify BTF presence via bpftool + /sys/kernel/btf/vmlinux before activation; conditional skip if absent.
- Tune noisy rules and route alerts to RESPONSE channel.
- Document Fargate viability (unresolved until bpftool check on real node).

## Capabilities

### New Capabilities

- `cd-stage11-runtime-security-falco`: Falco runtime security monitoring for Stage 11.

### Modified Capabilities

- (none)

## Impact

- Affected infra: node groups / Fargate task definitions (capabilities).
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- GuardDuty/Sysdig (de pago).
- Legacy kernel module driver (not viable on Fargate).

## Riesgos

- Fargate may not expose BTF/capabilities; conditional skip required.
- Noisy rules may cause alert fatigue; tuning needed.

## Dependencias

- `cd-stage11-observability-stack` (alert routing).
- Real node access for bpftool verification.

## Veredicto blocking/advisory

- **BLOCKING** desde día 1 **solo si la plataforma soporta eBPF** (cond. skip si BTF ausente o plataforma sin soporte eBPF, p. ej. ECS Fargate puro). Si la plataforma no soporta eBPF, reclasificar como conditional-ADVISORY con regla N/A explícita en design.md y §23.3.
