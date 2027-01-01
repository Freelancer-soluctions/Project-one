# ADR-0003: Shard × Ordering Precedence

## Status

Accepted

## Context

Project One runs tests in shards (ci-test-sharding spec) and applies fail-first ordering within each shard via the HistorySequencer. The interaction between shard assignment and ordering needs explicit documentation.

## Decision

- Fail-first ordering applies **within each shard**, not across shards.
- Shard assignment is **hash-based** (file path hash), not duration-based, until sharding is activated.
- Duration-based split (longer tests first across shards) is **deferred** until there is evidence it helps.

## Consequences

- Ordering effectiveness is measured per-shard via TTFF metric.
- When sharding activates, re-evaluate duration-based balancing.

## References

- ci-test-sharding spec
- smart-test-ordering spec
