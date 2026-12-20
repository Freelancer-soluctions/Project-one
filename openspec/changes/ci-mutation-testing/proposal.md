# Proposal

## Why

Mutation testing (StrykerJS) measures assertion strength. A nightly workflow already exists (`.github/workflows/coverage-mutation-nightly.yml`) with thresholds `{high:80, low:60, break:null}` in `.config/stryker.config.mjs`, a 0.5pp baseline regression gate in `scripts/ci/mutation-baseline.mjs`, HTML+JSON report + 14d artifact, and `coverageAnalysis: 'off'` (deliberate: coverage-exempt critical modules have no directly-importing tests). This change formalizes and completes it: non-round cron (already 03:15, offset from nightly-full-suite at 02:40 — keep or justify 02:17), skip-if-no-commits, force-full triggers on invalidation, quarantine exclusion on the mutation path, `actions/cache` for `stryker-incremental.json`, alerting/triage, and dead-man heartbeat.

## What Changes

- Cron at non-round minute (02:17 UTC) on main, only if new commits.
- Mode: `--incremental` with cached `stryker-incremental.json`.
- Full `--force` weekly (Sunday) to avoid drift; also force full if lockfile, Stryker config, Vitest config/version, or quarantine list changes.
- Scope (`mutate`): critical paths; exclude generated (OpenAPI/Prisma), tests, config, noisy mutants (`mutator.excludedMutations`).
- Thresholds in config: `{high:80, low:60, break:null}`; blocking = regression vs `stryker-baseline.json` (tolerance 0.5pp), not absolute score.
- Runner Vitest: `coverageAnalysis=perTest` (forced) + bail on first failure → only tests covering the mutant run.
- Determinism: dry run mandatory; Stage 4 quarantine list excluded from mutation run.
- Disable comments with reason: `// Stryker disable next-line M: reason` → waivers; count per release (script).
- Report: HTML + JSON + badge (Stryker dashboard or local artifact).
- Alerting: tool-failure (timeout/runner) ≠ score-drop; triage survivors in critical modules with owner.
- Dead-man's switch (ci-stage11-dead-man-switch) watches the cron.
- Skip if no new commits since last run.

## Capabilities

### New Capabilities

- `ci-mutation-testing`: Mutation testing pipeline (StrykerJS, separate pipeline, never merge gate).

### Modified Capabilities

- `coverage-mutation-testing` (main spec): extend cadence (non-round, skip-if-no-commits, weekly force, force-full triggers), scope/quarantine exclusion, alerting/triage, dry-run definition. Blocking rule unchanged (regression vs baseline).

## Impact

- Affected workflows: `.github/workflows/coverage-mutation-nightly.yml`.
- Affected config: `.config/stryker.config.mjs`, `scripts/ci/mutation-baseline.mjs`.
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3 (PIPELINE SEPARADO).

## Non-goals

- Merge gate (never).
- Full sweep on PR (use pr-diff advisory).
- Paid mutation testing services.

## Riesgos

- Full sweep runtime unmeasured (pilot required).
- Alerting routing depends on Stage 11 infra.
- Waiver counting script not yet implemented.

## Dependencias

- `ci-flaky-quarantine` (quarantine list — `scripts/ci/quarantine-exclude.mjs`)
- Generated-code exclusion: handled by critical-path inventory (currently contains 0 generated paths); no owning spec exists for Stage 3 codegen.

## Veredicto blocking/advisory

- **BLOCKING** (por regresión de baseline): única señal honesta de fuerza de assertions en paths críticos. Nunca merge gate.
