## MODIFIED Requirements

### Requirement: postbuild-analysis-complete

A `postbuild-analysis-complete` aggregator job SHALL exist in `ci.yml` with `name: Postbuild Analysis Complete` and
`needs: [repo-discovery, build-complete, client-sonarqube, server-sonarqube]`. It SHALL declare `always()`, so that
skipped members do not cascade a skip onto the aggregator itself.

This aggregator is the ANALYSIS branch of the post-build stage and SHALL NOT aggregate test jobs: static analysis is
a different taxonomy from testing, and merging the two would make a red `sonarqube` indistinguishable from a red
`e2e` in the Checks list. DepCheck is out of this aggregator: Stage 2 covers unused/missing dependencies with knip.

The Sonar jobs are path-scoped to `client`/`server`. Their `skipped` result SHALL be authorized only when the own area
did not change, when `vars.SONAR_ENABLED != 'true'` (gradual activation before credentials), or when the pull request
comes from a fork (no secrets available). Any other skip, failure or cancellation SHALL fail the aggregator.

#### Scenario: Post-build analysis aggregator needs resolution

- **WHEN** `postbuild-analysis-complete` is inspected
- **THEN** its `needs` array contains exactly `repo-discovery`, `build-complete`, `client-sonarqube`,
  `server-sonarqube` — no more, no less
- **AND** no test job and no depcheck job appears in it

#### Scenario: A red Sonar scan reaches the root aggregator through the analysis branch

- **WHEN** `client-sonarqube` or `server-sonarqube` is active and finalizes with `failure`
- **THEN** `postbuild-analysis-complete` finalizes with failure
- **AND** `postbuild-tests-complete` is unaffected and still reports its own verdict
- **AND** `ci-complete` finalizes with failure, because it lists `postbuild-analysis-complete` in its `needs`

#### Scenario: Sonar skip with the flip off

- **WHEN** `vars.SONAR_ENABLED != 'true'` and both Sonar jobs finalize as `skipped`
- **THEN** `postbuild-analysis-complete` executes and finalizes with success

#### Scenario: Unauthorized Sonar skip with the flip on

- **WHEN** `vars.SONAR_ENABLED == 'true'`, `server` changed and `server-sonarqube` finalizes as `skipped`
- **THEN** `postbuild-analysis-complete` finalizes with failure
- **AND** the verdict reports `server-sonarqube: skipped`

#### Scenario: Fork PR without secrets

- **WHEN** the pull request comes from a fork and both Sonar jobs finalize as `skipped`
- **THEN** the skip is authorized and `postbuild-analysis-complete` finalizes with success

#### Scenario: A red depcheck reaches the root aggregator through the analysis branch

- **WHEN** a Sonar job finalizes with `failure`
- **THEN** `postbuild-analysis-complete` finalizes with failure
- **AND** `postbuild-tests-complete` is unaffected and still reports its own verdict
- **AND** `ci-complete` finalizes with failure, because it lists `postbuild-analysis-complete` in its `needs`
- **AND** no depcheck job exists to report: Stage 2 covers that check with knip

#### Scenario: All analysis members disabled

- **WHEN** `client-sonarqube` and `server-sonarqube` finalize as `skipped` with `SONAR_ENABLED != 'true'`
- **THEN** `postbuild-analysis-complete` executes and finalizes with success
