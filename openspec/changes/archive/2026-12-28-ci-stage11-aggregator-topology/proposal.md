# Proposal

## Why

Stage 11 needs an aggregator topology following the Stage 8/9/10 pattern: `stage11-monitoring` (sub-aggregator) and `stage11-complete` (root), with conditional skip flags (BTF*AVAILABLE, FRONTEND_ENABLED) and engagement into `deploy-production.needs`. All \_included* members run pre-deploy; genuinely POST-CD work runs in separate workflows and is excluded.

## What Changes

- Add modes `stage11-monitoring` and `stage11-complete` to `scripts/ci/stage-aggregator-verdict.mjs`.
- Define `STAGE11_TOPOLOGY` map (mode → member jobs) with explicit inclusion/exclusion:
  - Included in deploy.yml: observability-stack, slo-error-budget, cloudwatch-alarms, runtime-security-falco, rum-core-web-vitals (conditional), incident-response-alerting, auto-remediation-ecs, aggregator wiring.
  - Excluded (separate workflows): synthetic-monitoring (synthetic-monitoring.yml), digest-rescan (trivy-digest-daily.yml), dora-export (dora-metrics.yml), uptime-sla-reporting (external watchdog), business-kpi (dashboard/reporting), feature-flag-kill-switch (provision), kill-switch-drill (scheduled), postmortem-process (governance), data-breach-notification-sic (compliance), status-page (external comms), backup-restore-drill (reporting), dead-man-switch (scheduled), stale-branch-cleanup (scheduled), registry-cleanup (scheduled), evidence-retention (post-CD), cache-hygiene (event-driven), secret-rotation-audit (post-CD), compute-validity (post-CD), access-review (governance), audit-trail-export (post-CD).
- Add conditional skip flag `BTF_AVAILABLE` (Falco); reuse existing `FRONTEND_ENABLED` flag (already read in stage8-performance, stage-aggregator-verdict.mjs:452).
- Add MODE_LABELS, DISABLED_JOBS entries and a `validateStage11Topology` function + tests.
- Wire sub-aggregator and `stage11-complete` in deploy.yml; engage `stage11-complete` into `deploy-production.needs` without cycle (with placeholder strategy for pending changes, per Stage 10).
- Document placement decision: Stage 11 members that are POST-CD run after deploy-production; the aggregator aggregates their verdicts without blocking the release itself for ADVISORY members.

## Capabilities

### New Capabilities

- `ci-stage11-aggregator-topology`: Stage 11 aggregator topology.

### Modified Capabilities

- (none)

## Impact

- Affected scripts: scripts/ci/stage-aggregator-verdict.mjs + tests.
- Affected workflows: .github/workflows/deploy.yml.
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md, docs/CONTEXT-CICD.md §3.3.

## Non-goals

- No new gates beyond aggregation.
- No paid tooling.

## Riesgos

- Cycle risk in needs graph; validate with actionlint and validateStage11Topology.
- Skip authorization must follow Stage 8 pattern.
- ADVISORY members inside a blocking aggregator: document that their failure is reported but does not fail stage11-complete.

## Dependencias

- All Stage 11 changes (observability, slo, cloudwatch, falco, rum, synthetic, digest-rescan, uptime, business-kpi, dora-export, aggregator).
- Landing order: aggregator lands last, using placeholders for pending members (Stage 9 precedent: `stage9-performance` with `needs: []`; Stage 10 D6 states the aggregator lands FIRST — here we land last because Stage 11 members are still in flight).

## Veredicto blocking/advisory

- **BLOCKING** desde día 1: el agregador es el gate de Stage 11.
