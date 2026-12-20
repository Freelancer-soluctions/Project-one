# Proposal

## Why

Kill-switch must be tested periodically to be trustworthy. Monthly drill in staging + quarterly game day in production (low-risk feature, agreed stop condition). Untested switch = hope, not control.

## What Changes

- Monthly drill in staging: flip → time → verify off → verify no side effects → log entry → flip back → time.
- Quarterly game day in production on low-risk feature with agreed stop condition.
- Attestation artifact stored.

## Capabilities

### New Capabilities

- `cd-stage11-kill-switch-drill`: Periodic kill-switch drill (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected workflows: scheduled drill workflow.
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Automated kill-switch (human-triggered only).

## Riesgos

- Drill in prod may cause disruption if stop condition not respected.

## Dependencias

- `cd-stage11-feature-flag-kill-switch`

## Veredicto blocking/advisory

- **ADVISORY**: operational cadence, not a deploy gate.
