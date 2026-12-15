# Design: cd-stage6-governance-deployment-registration

## ADR-1: Advisory by default

**Decision:** The deployment registration step is advisory (`continue-on-error: true`) unless explicitly configured as blocking via `DEPLOYMENT_REGISTRATION_BLOCKING=true`.

**Rationale:** The deployment object is evidence, not a gate. Blocking on it would make a GitHub API failure block deploys. The toggle allows teams with stricter requirements to make it blocking.

## ADR-2: No wiring to aggregator

**Decision:** G3 is NOT wired to `stage6-governance-complete` / ruleset 21227644. It is an advisory control.

**Rationale:** The deployment object is evidence of deploy occurrence, not a verification gate. G1 (attestation) and G2 (Pact) are the deploy gates. G3 provides audit trail only.

## ADR-3: Deployment ID lookup

**Decision:** GitHub does not expose the auto-created deployment's ID as a context variable for `environment:`-driven jobs. The step must look it up via `listDeployments` (by `environment` + `ref`) and then call `createDeploymentStatus`.

**Rationale:** This is a known limitation of GitHub Actions. The `actions/github-script` approach is the recommended workaround.

## ADR-4: External URL exposure

**Decision:** Publishing `STAGING_URL` as `external_url` makes the staging endpoint visible in the GitHub Environments tab (and to anyone with repo read). Rely on GitHub's secret masking; document the exposure trade-off.

**Rationale:** The staging URL is not a secret (it's a public endpoint), but it should be documented that it will be visible. No additional security risk beyond existing visibility.

## Threat Model

| Threat                                            | Mitigation                                                    |
| ------------------------------------------------- | ------------------------------------------------------------- |
| Deployment object not created (deployment: false) | Verify `environment: staging` present, no `deployment: false` |
| API failure blocks deploy                         | Advisory by default (`continue-on-error: true`)               |
| Empty STAGING_URL in private+Free                 | Guard `if: secrets.STAGING_URL != ''`                         |
| External URL exposure                             | Document trade-off; rely on GitHub secret masking             |

## Rollback Plan

- Remove the optional step (revert to default GitHub deployment object creation).
- No data loss (deployment objects are immutable audit records).
