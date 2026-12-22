# Tasks - ci-mutation-testing

## 1. Setup

- [ ] 1.1 Fix cron to non-round minute (02:17 UTC) or justify current 03:15 offset from 02:40 full-suite
- [ ] 1.2 Add skip-if-no-new-commits step (cached last-run SHA) with heartbeat ping on skip
- [ ] 1.3 Add force-full triggers (lockfile, stryker/vitest config, version, quarantine) via git diff
- [ ] 1.4 Add weekly Sunday full-force run
- [ ] 1.5 Scope mutate to critical paths; exclude generated/tests/config/noisy mutants
- [ ] 1.6 Add quarantine exclusion wiring (scripts/ci/quarantine-exclude.mjs) into mutation run
- [ ] 1.7 Add actions/cache for stryker-incremental.json (restore + save)
- [ ] 1.8 Enforce dry run before mutation
- [ ] 1.9 Wire alerting (tool-failure vs score-drop) + triage survivors with owner
- [ ] 1.10 Wire heartbeat ping for dead-man's switch (on completion and on skip)
- [ ] 1.11 Run pilot to measure full-sweep runtime
- [ ] 1.12 Baseline re-record step if score definition changes (reviewed PR)

## 2. Verificación

- [ ] 2.1 Run openspec validate ci-mutation-testing --strict
- [ ] 2.2 Update docs/traceability/ci-mutation-testing.md
- [ ] 2.3 Validate nightly run in staging
