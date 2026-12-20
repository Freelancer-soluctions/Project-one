# Proposal

## Why

Optional parallel sharding of full sweep into matrix jobs + custom JSON report merge, if runtime exceeds budget. Advisory.

## What Changes

- Parallel matrix sharding of full sweep (`--mutate file:start-end`) — **only if pilot (ci-mutation-testing task 1.11) shows runtime > budget**.
- Custom JSON report merge (no official merge command).
- Shard-planning job emitting matrix via `fromJSON`; fail-closed merge (incomplete report ≠ regression).

## Capabilities

### New Capabilities

- `ci-mutation-sharding`: Optional parallel sharding (advisory).

### Modified Capabilities

- (none)

## Impact

- Affected workflows: mutation workflow.
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Merge gate.

## Riesgos

- No official merge command (custom merge needed).

## Dependencias

- `ci-mutation-testing`

## Veredicto blocking/advisory

- **ADVISORY**: optional, only if runtime exceeds budget.
