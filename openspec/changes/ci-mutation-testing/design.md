# Design

## Context

See proposal.md — Why. Existing workflow `.github/workflows/coverage-mutation-nightly.yml` with `.config/stryker.config.mjs` and `scripts/ci/mutation-baseline.mjs`. Corrections: cron, thresholds, cost, force-full triggers.

## Goals / Non-Goals

**Goals:** Correct and formalize mutation testing pipeline as BLOCKING-by-baseline-regression, never merge gate.

**Non-Goals:** Merge gate; full sweep on PR; paid services.

## Decisions

- **ADR-001:** Thresholds in config `{high:80, low:60, break:null}`; blocking = regression vs baseline (0.5pp tolerance).
- **ADR-002:** `--mutate` scope from critical paths; exclude generated/tests/config/noisy.
- **ADR-005:** Keep `coverageAnalysis: 'off'` (rationale in stryker.config.mjs: coverage-exempt critical modules have no directly-importing tests; perTest would mark them NoCoverage → spurious blocking regression). Any score-definition change requires a baseline re-record via reviewed PR.
- **ADR-003:** Force full run on lockfile/stryker/vitest config/version/quarantine changes, detected via `git diff --name-only <last-run-sha>..HEAD` against a cached last-run SHA (no Stage 8 invalidation logic exists in repo).
- **ADR-004:** Dead-man's switch watches the cron.

## Risks / Trade-offs

- [Runtime unmeasured] → pilot before fixing cadence.
- [Alerting routing] → depends on Stage 11 infra.

## Migration Plan

1. Fix cron to 02:17 UTC.
2. Add force-full triggers.
3. Add skip-if-no-commits step.
4. Wire heartbeat ping.
5. Validate with pilot.

## Open Questions

- Full sweep runtime (measure with pilot).
- Badge hosting (dashboard vs local).

## Agregador

- Pipeline separado; no merge gate. No aggregator membership. Veredicto: ver proposal.md.
