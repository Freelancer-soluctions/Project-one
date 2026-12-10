## MODIFIED Requirements

### Requirement: Cosmetic quality gates fixed (if:false and || echo)

**Context:** `client-typecheck` and `server-typecheck` previously ran a masked type check under `if: false`, and
`client-sonarqube`/`server-sonarqube` were disabled dead gates without a documented activation path.

`client-typecheck` and `server-typecheck` SHALL run the real type check (`npm run type-check` when the script exists,
otherwise `npx tsc --noEmit`) as their final step, SHALL NOT declare `if: false`, and SHALL NOT use `|| echo` (or any
other `|| <command that exits 0>`) or `2>/dev/null` in a way that masks the checker's exit code: a type error SHALL
fail the job. `client-complexity` and `server-complexity` SHALL run ESLint with thresholds resolved from
`eslint.config.js` (no `--rule` CLI override) and SHALL NOT declare `if: false`.

`client-sonarqube`/`server-sonarqube` SHALL run a single SonarQube scan per PR/commit with
`sonar.qualitygate.wait` (timeout 300 s) enabled by `vars.SONAR_QUALITY_GATE_WAIT == 'true'`, consuming the merged unit
coverage plus the server integration coverage in one combined lcov. The advisory `SonarSource/sonar-quality-gate-check` + `continue-on-error` mechanism SHALL NOT be
used: a failed quality gate on new code SHALL fail the job. While `vars.SONAR_ENABLED != 'true'` (credentials not yet
provisioned) the jobs SHALL be skipped through that explicit flip, and the `postbuild-analysis` verdict SHALL authorize
the skip; they SHALL NOT be left as undocumented dead gates with `if: false`.

#### Scenario: Type check jobs are enabled

- **WHEN** `.github/workflows/ci.yml` is read
- **THEN** `client-typecheck` and `server-typecheck` SHALL NOT declare `if: false`

#### Scenario: Complexity jobs use the config as single source of truth

- **WHEN** `client-complexity` or `server-complexity` runs
- **THEN** it SHALL NOT declare `if: false`
- **AND** it SHALL NOT pass a `--rule` CLI override for `complexity`

#### Scenario: Sonar runs only with credentials

- **WHEN** `SONAR_ENABLED == 'true'` and `SONAR_TOKEN`/`SONAR_HOST_URL` are configured
- **THEN** `client-sonarqube`/`server-sonarqube` SHALL run the scan with the configured
  `sonar.qualitygate.wait` value
- **WHEN** `SONAR_ENABLED != 'true'`
- **THEN** those jobs SHALL be skipped through the explicit flip, never through an undocumented `if: false`

#### Scenario: Type check fails the job

- **WHEN** `client-typecheck` or `server-typecheck` runs against code containing a TypeScript error
- **THEN** the job SHALL exit non-zero and block the PR
- **AND** `grep -n "|| echo" .github/workflows/ci.yml` SHALL return no match inside those jobs

#### Scenario: Sonar quality gate blocks the PR

- **WHEN** `SONAR_ENABLED == 'true'` and `SONAR_QUALITY_GATE_WAIT == 'true'`, the Sonar scan completes and the
  "Sonar way" gate fails on new code
- **THEN** `sonar.qualitygate.wait` makes the job exit non-zero
- **AND** `postbuild-analysis-complete` finalizes with failure

#### Scenario: PR analysis uses pull request parameters

- **WHEN** el evento es `pull_request`
- **THEN** el scan recibe `sonar.pullrequest.key`, `sonar.pullrequest.branch` y `sonar.pullrequest.base`
- **AND** el gate evalúa el código nuevo del diff, no la rama completa

#### Scenario: Single scan with combined lcov

- **WHEN** `server-sonarqube` runs
- **THEN** it merges `coverage-merged-server` (unit) and `coverage-integration-server` into one lcov
- **AND** it passes that single file through `sonar.javascript.lcov.reportPaths`

#### Scenario: Gradual activation without credentials

- **WHEN** `vars.SONAR_ENABLED != 'true'`
- **THEN** both Sonar jobs finalize as `skipped`
- **AND** the skip is authorized by the postbuild-analysis verdict (ancillary evidence: no `continue-on-error`)

#### Scenario: Disabled jobs are not counted as passing gates

- **WHEN** a quality job is evaluated for merge-blocking purposes
- **THEN** a job with `if: false` SHALL be reported as `skipped` in the canonical table and SHALL NOT be described as
  an active gate in `docs/CONTEXT-CICD.md`
