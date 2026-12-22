# Proposal

## Why

Stale branch cleanup: delete branches inactive >30 days via gh. First enable "Automatically delete head branches" (may be blocked by rulesets). Job covers the rest: exclude default, protected, release, branches with open PR; dry-run.

## What Changes

- Enable auto-delete head branches setting (verify not blocked by rulesets).
- Job for remaining stale branches (>30d inactive): exclude protected, dry-run, notify.

## Capabilities

### New Capabilities

- `ci-stage11-stale-branch-cleanup`: Stale branch cleanup (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected workflows: scheduled cleanup job.
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Deleting protected/default/release branches.

## Riesgos

- Rulesets may block auto-delete setting.
- Accidental deletion without dry-run.

## Dependencias

- (none)

## Veredicto blocking/advisory

- **ADVISORY**: best-effort hygiene.
