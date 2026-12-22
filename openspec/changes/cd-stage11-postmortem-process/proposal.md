# Proposal

## Why

Blameless postmortems with defined triggers, template, and review gate improve incident learning. SRE book defines 5 triggers; no user-identifying data; review required before closing; anyone can request.

## What Changes

- Define postmortem triggers (downtime/degradation above threshold, data loss, on-call intervention, resolution time above threshold, monitoring failure).
- Provide template (impact, timeline, cause, what delayed detection/recovery).
- No user-identifying data; review required before closing; actions with owner/date/measurable criteria.

## Capabilities

### New Capabilities

- `cd-stage11-postmortem-process`: Blameless postmortem process (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Paid incident management platforms.

## Riesgos

- Postmortems without review = no learning.

## Dependencias

- (none)

## Veredicto blocking/advisory

- **ADVISORY**: process artifact, not a deploy gate.
