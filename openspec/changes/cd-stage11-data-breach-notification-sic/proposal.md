# Proposal

## Why

Colombia SIC/RNBD requires reporting data breaches within 15 business days (Responsable and Encargado report separately, non-substitutive). If project-one processes personal data in Colombia, this is a legal obligation with a deadline.

## What Changes

- Define 15-business-day SIC/RNBD report runbook.
- Clarify Responsable vs Encargado (each reports independently).
- RNBD registration path vs SIC online form path.
- Data-subject notification case-by-case (no general legal deadline).
- Jurisdiction annotation (Colombia default; map to local DPA if different).

## Capabilities

### New Capabilities

- `cd-stage11-data-breach-notification-sic`: Data breach notification runbook (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Legal advice (confirm with counsel).
- Non-Colombia jurisdictions (mapped, not implemented).

## Riesgos

- Jurisdiction assumption (Colombia default).
- Role confusion (Responsable vs Encargado).

## Dependencias

- (none — runbook; consumes incident-response)

## Veredicto blocking/advisory

- **BLOCKING**: compliance obligation if processing personal data in Colombia.
