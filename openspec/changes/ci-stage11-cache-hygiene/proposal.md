# Proposal

## Why

Cache hygiene: purge old Actions caches, temp files, build caches. Cache corruption can cause false greens. Purge by event (PR closed), not cron; native eviction covers the rest.

## What Changes

- Purge old Actions caches, temp files, build caches.
- Purge by event (PR closed), not cron.

## Capabilities

### New Capabilities

- `ci-stage11-cache-hygiene`: Cache hygiene (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected workflows: cache purge job.
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Custom cache eviction (native covers it).

## Riesgos

- Accidental cache deletion.

## Dependencias

- (none)

## Veredicto blocking/advisory

- **ADVISORY**: best-effort hygiene.
