# Design

## Context

See proposal.md — Why. Free options: LaunchDarkly Developer (free forever, no card, 1 project, 3 envs, 5 conns) or Unleash OSS (self-host, 1 project, 2 envs, 5k flags, AGPL-3.0 v8+).

## Goals / Non-Goals

**Goals:** Free kill-switch + server-side gating + fail-closed + audit.

**Non-Goals:** Paid tiers; complex experimentation.

## Decisions

- **ADR-001:** LaunchDarkly Developer as default (no infra); Unleash OSS as fallback (self-host, license review).
- **ADR-002:** Fail-closed default on service unreachability, scoped to non-critical flags only; critical-path flags (booking/payment) MUST define an explicit fail-open or cached-last-known-good fallback documented per flag. Blast radius of a flag-service outage must be assessed per flag.

## Risks / Trade-offs

- [LD growth limits] → upgrade plan to Foundation.
- [Unleash AGPL] → license review if modified/served.
- [Service outage] → fail-closed default.

## Migration Plan

1. Provision in staging; verify toggle + fail-closed.
2. Promote to production.

## Open Questions

- Final provider choice (LD vs Unleash).

## Agregador

- Excluded from `stage11-monitoring`/`stage11-complete` (per aggregator proposal: separate-workflow/standalone). BLOCKING verdict enforced via release-readiness checklist + manual gate (documented in tasks), not via aggregator membership.
- Veredicto: ver proposal.md.
