# Proposal

## Why

Stage 11 needs an immutable audit trail export: GitHub audit log (Free/Team: no API/Git events, no streaming; orgs Git events 7-day) + runs/logs, exported via polling REST API with SHA-256 manifest to immutable storage (S3 Object Lock). Without this, compliance evidence is lost.

## What Changes

- Export audit trail (git history signed, approvals/waivers Stage 9, deployment events Stage 10, incidents Stage 11, CloudTrail copy). GitHub audit log is NOT available on Free/Team (no API/Git events, no streaming); on Enterprise, stream it; otherwise document as accepted gap. Actions runs/logs (API-able) are the primary source on Free/Team.
- SHA-256 manifest per file; immutable storage (S3 Object Lock governance/compliance).
- Periodic polling for Free/Team (no streaming); streaming if Enterprise available.
- Periodic recovery test + hash verification.

## Capabilities

### New Capabilities

- `cd-stage11-audit-trail-export`: Audit trail export to immutable storage (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected workflows: scheduled export job.
- Affected infra: S3 Object Lock bucket.
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Enterprise streaming (only if available).
- Paid SIEM.

## Riesgos

- Free/Team audit log limits (no API/Git events, 7-day Git events).
- Storage cost (Object Lock + versioning).

## Dependencias

- `cd-stage11-evidence-retention` (immutable storage).

## Veredicto blocking/advisory

- **BLOCKING**: compliance evidence must be preserved.
