# Proposal

## Why

Stage 11 needs uptime tracking (99.9%) plus an external watchdog that alerts when the synthetic check STOPS running, using a free-tier provider whose ToS is verified (UptimeRobot free excludes heartbeat; use Healthchecks.io/Better Stack).

## What Changes

- Track 99.9% uptime from real traffic (ALB/Prometheus).
- Configure external watchdog (Healthchecks.io or Better Stack) with tolerance > expected schedule delay.
- Document UptimeRobot ToS contradiction and avoid relying on it for heartbeat.

## Capabilities

### New Capabilities

- `cd-stage11-uptime-sla-reporting`: Uptime tracking + external watchdog (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected workflows: synthetic monitoring (heartbeat).
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Paid uptime providers beyond free tier.
- SLA contractual reporting (only if contract requires).

## Riesgos

- Free-tier provider ToS ambiguity (unresolved).
- Schedule delays may cause false positives; tolerance must exceed expected delay.

## Dependencias

- `cd-stage11-synthetic-activation` (synthetic check).
- External provider account.

## Veredicto blocking/advisory

- **ADVISORY**: pure reporting/notification; job must still run and notify on failure.
