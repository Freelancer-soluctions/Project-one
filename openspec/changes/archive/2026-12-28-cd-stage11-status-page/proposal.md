# Proposal

## Why

Stage 11 needs a free self-hosted status page for incident communication. Options: Uptime Kuma (MIT), OpenStatus (AGPL), Upptime (GitHub Pages+Actions, hosting 0), Kener, Gatus.

## What Changes

- Select and deploy a free self-hosted status page.
- Incident comms + component status + subscriber notifications.

## Capabilities

### New Capabilities

- `cd-stage11-status-page`: Free self-hosted status page (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected infra: hosting (self-host).
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Paid status page (Atlassian Statuspage, Better Stack).

## Riesgos

- Tool choice pending (unresolved).
- Hosting cost if self-hosted on paid infra.

## Dependencias

- `cd-stage11-incident-response-alerting` (task 1.4 integrates announcements with incident response)

## Veredicto blocking/advisory

- **ADVISORY**: external comms, not a deploy gate.
