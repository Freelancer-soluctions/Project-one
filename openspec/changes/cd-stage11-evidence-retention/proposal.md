# Proposal

## Why

Stage 11 needs evidence retention policy with classes A (CI artifacts 7-30d), B (release evidence 90d → archive), C (compliance/audit → immutable S3 Object Lock). GitHub immutable releases protect tag/assets but not against deletion. Storage cost = storage + requests + retained versions.

## What Changes

- Define retention classes A/B/C with periods.
- Rotate/archive/expire per class.
- Immutable store (S3 Object Lock) for class C.
- GitHub immutable releases: publish after prod smoke (tag burned if deleted).

## Capabilities

### New Capabilities

- `cd-stage11-evidence-retention`: Evidence retention policy (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected workflows: retention jobs.
- Affected infra: S3 Object Lock bucket.
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Paid archival services.

## Riesgos

- Storage cost (versioning auto).
- Mode decision (governance vs compliance) pending.

## Dependencias

- `cd-stage9-evidence-archive`
- `cd-stage10-immutable-release` (publish-after-smoke owned by Stage 10)

## Veredicto blocking/advisory

- **BLOCKING**: compliance evidence must be retained.
