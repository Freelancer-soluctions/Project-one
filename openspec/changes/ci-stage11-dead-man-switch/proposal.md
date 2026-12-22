# Proposal

## Why

Vigilancia de jobs programados: cada workflow con cron emite un latido al terminar; alarma de frescura FUERA de Actions. Cubre re-scan, drift, Prowler, soak, Stryker, synthetic monitoring, export DORA, limpiezas. Repo público: el latido detecta la desactivación tras 60 días sin actividad.

## What Changes

- Free heartbeat tool (Healthchecks.io 20 checks / Better Stack 10 / Cronitor 5).
- Each scheduled workflow pings on completion.
- Alert if ping missing (dead-man's switch).

## Capabilities

### New Capabilities

- `ci-stage11-dead-man-switch`: Dead-man's switch for scheduled jobs (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected workflows: all scheduled workflows.
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Paid monitoring beyond free tier.

## Riesgos

- Free-tier caps (20/10/5 checks).
- Cron weekly/monthly support unverified (max timeout 1 day on free).

## Dependencias

- `cd-stage11-uptime-sla-reporting` (paired)

## Veredicto blocking/advisory

- **BLOCKING**: safety control for scheduled jobs.
