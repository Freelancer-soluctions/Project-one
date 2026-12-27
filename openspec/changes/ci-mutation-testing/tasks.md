# Tasks - ci-mutation-testing

## 1. Setup

- [x] 1.1 Fix cron to non-round minute (02:17 UTC) or justify current 03:15 offset from 02:40 full-suite
- [x] 1.2 Add skip-if-no-new-commits step (cached last-run SHA) with heartbeat ping on skip
- [x] 1.3 Add force-full triggers (lockfile, stryker/vitest config, version, quarantine) via git diff
- [x] 1.4 Add weekly Sunday full-force run
- [x] 1.5 Scope mutate to critical paths; exclude generated/tests/config/noisy mutants
- [x] 1.6 Add quarantine exclusion wiring (scripts/ci/quarantine-exclude.mjs) into mutation run
- [x] 1.7 Add actions/cache for stryker-incremental.json (restore + save)
- [x] 1.8 Enforce dry run before mutation
- [x] 1.9 Wire alerting (tool-failure vs score-drop) + triage survivors with owner
- [x] 1.10 Wire heartbeat ping for dead-man's switch (on completion and on skip)
- [ ] 1.11 Run pilot to measure full-sweep runtime
- [x] 1.12 Baseline re-record step if score definition changes (reviewed PR)

## 2. Verificación

- [x] 2.1 Run openspec validate ci-mutation-testing --strict
- [x] 2.2 Update docs/traceability/ci-mutation-testing.md
- [ ] 2.3 Validate nightly run in staging
