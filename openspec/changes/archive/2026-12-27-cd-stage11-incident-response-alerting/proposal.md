# Proposal

## Why

Stage 11 needs incident response + on-call alerting at zero cost. Free tiers exist (JSM Free 3 agents/200 SMS/mo, PagerDuty Free 5 users/100 SMS+phone/mo, Grafana IRM Free 3 users) but with documented limits (SMS quotas, voice paid, routing depth). Without this, outages go unnoticed and violate monitoring SLO.

## What Changes

- Select and provision a free-tier incident response tool (JSM Free OR PagerDuty Free OR Grafana IRM Free) with on-call schedule + escalation policy + routing rule.
- Wire SNS notifications from CloudWatch alarms (ci-stage11-cloudwatch-alarms) into the chosen tool.
- Define runbook per MONITORING alert (burn-rate, Falco, uptime, crash loop) + escalation.
- Document SMS paging decision for Colombia (Grafana IRM Free excludes Colombia SMS → use JSM/PagerDuty or push/email/Slack).
- Severity classification SEV1-SEV4 + roles (IC, Comms, Ops).

## Capabilities

### New Capabilities

- `cd-stage11-incident-response-alerting`: Free-tier incident response + on-call (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected workflows: deploy.yml (SNS notify), Stage 11 monitoring.
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Paid on-call beyond free tier (voice paging, advanced routing).
- Auto-remediation (separate change).

## Riesgos

- SMS quota exhaustion under high alert volume.
- Tool choice affects channel availability (Colombia SMS).

## Dependencias

- `ci-stage11-cloudwatch-alarms`
- `cd-stage11-synthetic-activation`
- `cd-stage11-slo-error-budget`
- `ci-stage11-aggregator-topology` (membership declaration)

## Veredicto blocking/advisory

- **BLOCKING** desde día 1: sin incident response, outages pasan desapercibidos.
