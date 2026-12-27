# Design

## Context

See proposal.md — Why. Options: Uptime Kuma (MIT, ~90k★, 90+ notifiers), OpenStatus (AGPL), Upptime (GitHub Pages+Actions, hosting 0), Kener (MIT), Gatus (Apache).

## Goals / Non-Goals

**Goals:** Free self-hosted status page with incident comms.

**Non-Goals:** Paid status page services.

## Decisions

- **ADR-001:** Uptime Kuma selected (MIT, mature, 90+ notifiers, image `louislam/uptime-kuma:1.23.16`). OpenStatus discarded for AGPL self-host; Upptime (MIT) kept as zero-hosting fallback; Kener (MIT) and Gatus (Apache-2.0) documented alternatives. Decision closed in task 1.1 (SSOT `config/status-page.json`).
- **ADR-002:** Hosting is self-host on existing ECS Fargate (256/512) with persistent EFS mounted at `/app/data`, public ALB (HTTP 80, optional HTTPS with ACM `certificate_arn`), optional WAF association and CloudWatch logs. Terraform module `infrastructure/modules/status-page` wired in `infrastructure/envs/staging/main.tf` with `status_page_image` and `status_page_certificate_arn`.
- **ADR-003:** Incident response integration via runbook `docs/runbooks/incidents/status-page-announcement.md` + webhook. Owner role `communications`; announcement statuses `investigating|identified|monitoring|resolved`; severity→components SEV1 api/web/database, SEV2 api/database, SEV3 api, SEV4 none; update cadence SEV1 30 / SEV2 60 / SEV3 120 / SEV4 480 min; no PII.

## Risks / Trade-offs

- [Tool choice pending] → closed: Uptime Kuma (ADR-001).
- [Hosting cost] → self-host Fargate/EFS shares platform ECS; Upptime remains fallback if compute budget is zero.
- [External comms can leak PII] → announcement builder rejects emails and personal-data keys; runbook requires no PII.

## Migration Plan

1. Deploy in staging; verify (Terraform apply pending in real AWS environment).
2. Promote to production.

## Open Questions

- None. Final tool choice closed: Uptime Kuma (MIT), self-host ECS Fargate + EFS.

## Implementation Results

- Config SSOT: `config/status-page.json`; fixtures `config/status-page.attestation.sample.json` and `config/status-page.incident-sample.json`.
- Terraform: `infrastructure/modules/status-page/{main.tf,variables.tf,outputs.tf}` and staging wiring in `infrastructure/envs/staging/{main.tf,variables.tf}`.
- Runbook: `docs/runbooks/incidents/status-page-announcement.md`.
- Script: `scripts/ci/status-page.mjs` (`verify`, `attestation`, `announce`) with tests `scripts/ci/status-page.test.mjs`.
- Docs/traceability: `docs/ci-cd/stage11-status-page.md`, `docs/traceability/cd-stage11-status-page.md`.
- Verified locally: `verify`, `attestation`, `announce` against fixtures; `openspec validate --strict`. Not executed: real Terraform apply/deploy, real accessibility/TLS check, real SMTP/email subscriber delivery, real incident announcement delivery (no AWS/SMTP credentials here). Task 2.3 validated via fixture/attestation schema; live validation remains pending/unverified.

## Agregador

- External comms; no merge gate. Excluded from `stage11-monitoring` and `stage11-complete`. Veredicto: ADVISORY (ver proposal.md).
