# Proposal

## Why

Trend scoreboard for mutation scores: artifact retention (14-30d), badge (Stryker dashboard or local), waiver count per release. Informativo.

## What Changes

- HTML + JSON + badge report.
- Trend storage (artifact 14-30d; storage 500 MB Free).
- Waiver counting script (Stryker disable comments with reason).

## Capabilities

### New Capabilities

- `ci-mutation-trend`: Mutation trend scoreboard (advisory).

### Modified Capabilities

- (none)

## Impact

- Affected workflows: mutation workflow (report step).
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Merge gate.
- Paid dashboard services.

## Riesgos

- Badge hosting (third-party dashboard availability for private repos).

## Dependencias

- `ci-mutation-testing`

## Veredicto blocking/advisory

- **ADVISORY**: informativo.
