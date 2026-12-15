# Change: cd-stage6-governance-deployment-registration

## Tasks

### 1. Verification

- [ ] G3-T1 Confirm `environment: staging` in the deploy job of `deploy.yml` and remove `deployment: false` if present.
- [ ] G3-T2 Add `deployments: write` permission to `deploy-staging` job (required for `actions/github-script` deployment status updates).
- [ ] G3-T3 Add optional step to update deployment state (external URL + log URL) via `actions/github-script` with: advisory by default (`continue-on-error: true`), toggle `DEPLOYMENT_REGISTRATION_BLOCKING=true` to make blocking, guard `if: secrets.STAGING_URL != ''` for private+Free, exact API calls (lookup deployment by `environment`/`ref` via `listDeployments`, then `createDeploymentStatus` with `external_url` + `log_url`), and external URL exposure documented.
- [ ] G3-T4 Add negative-test task for the optional step (empty URL skip, API 403, missing permission).

### 2. Documentación

- [ ] G3-T5 Document limitation: private repo + Free (protection rules/secrets/vars not available).
- [ ] G3-T6 Document decision not to wire G3 into `stage6-governance-complete` / ruleset 21227644 (advisory control).
- [ ] G3-T7 Update `docs/ci-cd/stage-6-deploy-staging-adjusted.md` with deployment registration section.

### 3. Verificación

- [ ] G3-T8 Run `openspec validate cd-stage6-governance-deployment-registration --strict` and confirm no errors.
- [ ] G3-T9 Verify Deployment object appears after a test deploy (advisory).
