# Change: cd-stage6-governance-deployment-registration

## Why

Stage 6 GOVERNANCE allows (optional) registration of the deployment in GitHub's deployment object system. A job with `environment: staging` creates a deployment object by default (`deployment: false` disables it). This provides free deployment tracking (URL, SHA, status) as an alternative to ITSM registration, which requires paid tiers (Jira Service Management Premium, ServiceNow enterprise).

## What Changes

- Ensure the deploy job uses `environment: staging` (not `deployment: false`) so GitHub creates the deployment object automatically.
- Add optional step with `actions/github-script` or REST to update deployment state with external URL (ALB/DNS) and log URL (run). **Advisory by default** (`continue-on-error: true`), with a toggle to make it blocking. Guard: `if: secrets.STAGING_URL != ''` (skip gracefully in private+Free where secrets are unavailable). Exact API calls: lookup deployment by `environment`/`ref` via `listDeployments`, then `createDeploymentStatus` with `external_url` + `log_url`. Note: GitHub does not expose the auto-created deployment's ID as a context variable; it must be looked up via the API.
- Document limitation: in repo private + Free, the deployment object is created (environment is implicitly created when referenced in the workflow), but protection rules, secrets, and variables of environment are NOT available (only public repos in Free). The step must skip gracefully if `STAGING_URL` is empty.
- Security: publishing `STAGING_URL` as `external_url` makes the staging endpoint visible in the GitHub Environments tab (and to anyone with repo read). Rely on GitHub's secret masking; document the exposure trade-off.
- No wiring to `stage6-governance-complete` / ruleset 21227644 (advisory control, not a deploy gate).
- No cost. No blocking (advisory by default, configurable to blocking).

## Non-Goals (scope boundary)

- No change record/ticket linkage (ServiceNow/Jira) (→ Stage 9/10).
- No attestation verification (→ G1).
- No Pact gates (→ G2).

## Impact

- Affected specs: none (`skip_specs: true` — operational change)
- Affected code: `.github/workflows/deploy.yml`, `docs/ci-cd/stage-6-deploy-staging-adjusted.md`
- Esfuerzo: **S** (small)
- Bloqueante para: ninguno (G3 es independiente de G1/G2)

## Dependencies

- C1 (`cd-stage6-pipeline-activation`) — workflow enabled + environments configured.
- GitHub Environments (implicit creation when referenced in workflow).

## Risks

- In repo private + Free: deployment object created but without protection rules/secrets/variables.
- If `deployment: false` is set (accidentally), no deployment object is created.
- Optional step failure should not block deploy (advisory by default).
- External URL exposure: staging endpoint visible in GitHub Environments tab.

## Decisions

- **Advisory by default:** the deployment registration step is advisory (`continue-on-error: true`) unless explicitly configured as blocking.
- **Toggle:** env var `DEPLOYMENT_REGISTRATION_BLOCKING=true` to make it blocking.
- **External URL:** ALB/DNS of staging environment (from `secrets.STAGING_URL`).
- **Log URL:** GitHub Actions run URL.
- **No wiring to aggregator:** advisory control, not a deploy gate.

## Blocking from day 1

- Opcional (advisory by default). Configurable to blocking if desired.
