# Change: cd-stage6-drift-detection

## Why

Stage 6 SECURITY requires drift detection: `terraform plan -refresh-only -detailed-exitcode` (if IaC is Terraform). C5 (`cd-stage6-iac-terraform`) defers drift detection to Stage 10, but the SECURITY box wants it as a blocking control. Without drift detection, manual changes to infrastructure (console) pass unnoticed, creating a security gap (unauthorized infrastructure modifications).

## What Changes

- Workflow scheduled (nocturno) that runs `terraform plan -refresh-only -detailed-exitcode` against the remote state. **Nightly only** (not per-deploy), per the authoritative reference doc (`ci-cd-pipeline-empresarial.md` §Stage 6 SECURITY). Per-deploy drift check is out of scope unless explicitly justified.
- Script `scripts/ci/infrastructure-drift-detection.mjs` (+ tests) that parses the exit code and plan JSON, generates a drift report (resources added/modified/deleted outside Terraform).
- Exit code handling: 0 = no drift (success), 1 = error (fail), 2 = drift detected (block by default per "blocking from day 1" philosophy; configurable to alert only).
- Artifact of evidence (90d, SARIF or JSON) + upload to Code Scanning (optional).
- Job `drift-check` in the scheduled nightly workflow (NOT per-deploy; nightly-only per the decision above). Per-deploy drift check is out of scope unless explicitly justified.
- (REMOVED) Append `drift-check` to `stage6-security-complete` aggregator — descoped: nightly-only job is not a deploy gate. S1 owns the aggregator; S2 does not append.
- Doc `docs/ci-cd/stage-6-drift-detection.md`.
- Spec `openspec/changes/cd-stage6-drift-detection/specs/infrastructure-drift/spec.md` (ADDED: no drift without detection, exit code handling, evidence, override mechanism).

## Non-Goals (scope boundary)

- No auto-correct drift (only detect and alert/block).
- No drift of app code (→ SAST/SCA).
- No driftctl (quitado de la caja: modo mantenimiento, sin reemplazo oficial).
- No HCP Terraform managed drift detection (pago; alternativa gratuita = cron en Actions).
- No reimplementation of Checkov scan (→ S1/C5).

## Impact

- Affected specs: new capability `infrastructure-drift` (ADDED requirements: drift detection runs nightly; exit code 2 generates finding and blocks (or alerts) per configuration; evidence uploaded as artifact 90d; nightly control is not a deploy gate; override mechanism with audit log)
- Affected code: `scripts/ci/infrastructure-drift-detection.mjs`, `scripts/ci/infrastructure-drift-detection.test.mjs`, `.github/workflows/infrastructure-drift.yml`, `.github/workflows/deploy.yml`
- Esfuerzo: **M** (medium)
- Bloqueante para: ninguno (S2 es independiente de S3/S4/S5)

## Dependencies

- C5 (`cd-stage6-iac-terraform`) — remote state + modules.
- C1 (`cd-stage6-pipeline-activation`) — environment `staging` + OIDC.
- S1 (`cd-stage6-security-iac-plan-scan`) — owns mode `stage6-security` and aggregator `stage6-security-complete`. S2 does NOT append `drift-check` (descoped: nightly-only job is not a deploy gate).

## Risks

- False positives if state is stale (mitigate with complete import in C5 task 3.1/3.4; document triage process).
- Cost of nightly execution (mitigate with `if: github.event_name == 'schedule'`).
- In public repos, scheduled workflows deactivate after 60 days without activity (mitigate with keepalive or private repo).
- Exit code 2 blocking vs alerting is a design decision (default: block per "blocking from day 1").

## Decisions

- **Nightly-only vs per-deploy:** Nightly only (per authoritative reference doc: "Programado en pipeline nocturno separado (cron sobre main), no en cada deploy"). Per-deploy drift check is out of scope unless explicitly justified and documented as an override.
- **Blocking vs alerting:** Block by default (exit code 2 = fail). Configurable to alert-only via env var `DRIFT_MODE=alert`. Override: `workflow_dispatch` input `override_drift=true`, gated by the repository write access GitHub already requires to dispatch a workflow (maintainers), with an audit entry in the run summary.
- **OIDC role:** Read-only AWS credentials via OIDC for the nightly workflow (least privilege: `terraform plan -refresh-only` needs read-only AWS creds).
- **Public repo keepalive:** Document the 60-day deactivation risk; recommend either (a) private repo, or (b) a keepalive workflow that triggers the scheduled workflow.
- **Stale state triage:** Document known stale-state drift patterns; provide a baseline mechanism for known drift.

## Blocking from day 1

- Exit code 2 = fail (default; configurable to alert via `DRIFT_MODE=alert`).
- Exit code 1 = fail (error).
- Exit code 0 = success.
- (REMOVED) Cableado al agregador `stage6-security-complete` — descoped: nightly-only job is not a deploy gate.
- Override: `workflow_dispatch` input `override_drift=true` gated by repository write access, with audit log in the run summary.
