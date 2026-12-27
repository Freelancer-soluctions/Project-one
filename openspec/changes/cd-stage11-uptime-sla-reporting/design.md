# Design

## Context

See proposal.md — Why. UptimeRobot free excludes heartbeat; use Healthchecks.io / Better Stack.

## Goals / Non-Goals

**Goals:** Uptime tracking + external watchdog with tolerance.

**Non-Goals:** Paid providers; contractual SLA reporting.

## Decisions

- **ADR-001:** Healthchecks.io selected with Hobbyist free plan (20 checks, cron heartbeat, ping URL stored as GitHub secret `HEALTHCHECKS_PING_URL`). ToS verification (2026-12-22): Terms https://healthchecks.io/terms (updated 2026-11-19) contain no clause forbidding commercial use; FAQ https://healthchecks.io/faq/ says Hobbyist is intended for personal use, commercial use is tolerated and companies are expected to move to Business; pricing https://healthchecks.io/pricing confirms 20 checks at $0. Result recorded as `verified-with-caveat`; the Healthchecks software is BSD-3 and can be self-hosted as fallback. UptimeRobot free is discarded (no heartbeat + contradictory ToS). Better Stack free (10 checks) and Cronitor free (5 checks) are documented alternatives. Real account/check/secret provisioning is pending external account creation (`pending-external-account`).
- **ADR-002:** Heartbeat ping at job completion (not start) via a final `if: always()` step in `.github/workflows/synthetic-monitoring.yml` with `curl -fsS --retry 3 --max-time 10 "$HEALTHCHECKS_PING_URL"`. Tolerance 900 min (15 h) > expected schedule delay 840 min (14 h); check period 6 h (360 min) and cron `0 */6 * * *`; DOWN alert after 21 h without ping (6 h + 15 h).
- **ADR-003:** Uptime target 99.9% computed from real user traffic, not synthetic alone: primary AWS ALB `(RequestCount - HTTPCode_Target_5XX_Count) / RequestCount`, cross-check Prometheus `http_requests_total{status_code!~"5..",traffic_marker="user"}`; rolling window 30 days (30 or 90 allowed); marked smoke/load/pentest traffic excluded.

## Risks / Trade-offs

- [False positives] → tolerance 15 h exceeds expected 14 h schedule delay with 1 h margin.
- [ToS ambiguity] → verified with caveat; Healthchecks.io BSD-3 self-host fallback documented; review plan periodically.
- [Missing secret] → workflow warns and skips ping without breaking synthetic monitoring until provisioning; staging alert validation remains pending.

## Migration Plan

1. Create Healthchecks.io check (cron `0 */6 * * *`, grace 900 min) and store `HEALTHCHECKS_PING_URL` in GitHub.
2. Run synthetic workflow manually in staging; validate heartbeat ping and missed-run alert.
3. Promote to production.

## Open Questions

- None. Final provider choice closed: Healthchecks.io Hobbyist (with BSD-3 self-host fallback).

## Implementation Results

- Config SSOT: `config/uptime-sla-reporting.json`; fixtures `config/uptime-sla-reporting.sample-traffic.json` and `config/uptime-sla-reporting.sample-watchdog.json`.
- Workflow: `.github/workflows/synthetic-monitoring.yml` now includes the `Heartbeat watchdog (Healthchecks.io)` step with `if: always()` and secret `HEALTHCHECKS_PING_URL`.
- Script: `scripts/ci/uptime-sla-reporting.mjs` (`verify`, `uptime`, `watchdog`) with tests `scripts/ci/uptime-sla-reporting.test.mjs`.
- Docs/traceability: `docs/ci-cd/stage11-uptime-sla-reporting.md`, `docs/traceability/cd-stage11-uptime-sla-reporting.md`.
- Verified locally: config/tolerance check, workflow heartbeat check, sample uptime report (99.95%, MEETS_TARGET), sample missed-run watchdog evaluation (DOWN, alert true), `verify`, `openspec validate --strict`. Not executed: real Healthchecks.io check ping, real staging alert, ALB/Prometheus live query (no provider account/AWS/staging here). Task 2.3 validated by fixture simulation; live staging validation remains pending/unverified.

## Agregador

- ADVISORY; excluded from `stage11-monitoring` and `stage11-complete` per `ci-stage11-aggregator-topology` (separate workflow / external watchdog); no job in `deploy.yml`. Veredicto: ADVISORY (ver proposal.md).
