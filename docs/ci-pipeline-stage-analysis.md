# CI Pipeline Stage Analysis — `ci.yml` + `build.yml`

> Source of truth: `.github/workflows/ci.yml` (5,955 lines, 82 jobs) and
> `.github/workflows/build.yml` (1,578+ lines, 15 jobs), plus the shared verdict
> script `scripts/ci/stage-aggregator-verdict.mjs`.
> Generated as a read-only analysis; no workflow files were modified.

---

## 1. Overview

Project One runs **two workflows** that overlap in purpose:

|             | `ci.yml` (`name: CI`)                                                                                                     | `build.yml` (`name: Build`)                                                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Triggers    | `pull_request` (main), `merge_group`, `workflow_dispatch`                                                                 | `pull_request` (main), `push` (main + `v*.*.*` tags), `merge_group`, `workflow_dispatch`, `schedule` (Mon 03:30 UTC), `workflow_call` |
| Role        | Full quality pipeline: prebuild gates → source builds → postbuild tests/security/analysis → root aggregator `CI Complete` | Docker image pipeline: compile → image → attest/scan/validate → stage aggregators ending in `Build Complete (build.yml)`              |
| Consumed by | —                                                                                                                         | **Also invoked as a reusable workflow** by `ci.yml`'s `build` job (`uses: ./.github/workflows/build.yml`)                             |

**ci.yml has NO `push` trigger and NO `schedule`.** Everything ci.yml does happens on
PR, merge-queue, or manual dispatch only. On a direct push to `main`, only `build.yml`
runs.

---

## 2. Stage-by-stage job inventory

### Stage 1 — Pre-commit hooks (local, not CI)

Lives in `.husky/` (pre-commit, commit-msg, pre-push). Not part of either workflow;
informational placeholder in `ci.yml` (line 174).

### Stage 2 — PRE-BUILD / VALIDATE (source-level, no build dependency)

All jobs below depend (directly or transitively) on the entry job `repo-discovery`
(path-filtered change detection; lines 44–171).

#### Substage 2A — Governance

| Job (id)            | `name`                               | needs | `if` condition                   |
| ------------------- | ------------------------------------ | ----- | -------------------------------- |
| `toolchain-verify`  | Governance: Toolchain Verify (Mise)  | —     | _(none — all ci.yml events)_     |
| `verify-signatures` | Governance: Verify Commit Signatures | —     | `pull_request \|\| merge_group`  |
| `commit-lint`       | Governance: Commit Lint              | —     | _(none; steps are event-scoped)_ |
| `dco`               | Governance: DCO                      | —     | _(none; steps are event-scoped)_ |
| `sast`              | Governance: SAST (Semgrep)           | —     | `pull_request`                   |
| `config-drift`      | Prebuild Governance: Config Drift    | —     | _(none)_                         |

#### Substage 2B — Code quality (all `needs: repo-discovery`)

| Job                                                                                                                                                                                               | `if` condition                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `client-lint`, `client-format-check`, `client-typecheck`, `client-complexity`, `client-dead-code`, `client-import-bounds`, `frontend-budgets`, `bundle-analysis`†, `frontend-sourcemaps-hygiene`† | `outputs.client == 'true' && event == 'pull_request'`            |
| `server-lint`, `server-format-check`, `server-typecheck`, `server-complexity`, `server-dead-code`, `server-import-bounds`, `db-contract`, `api-contract`, `api-breaking-changes`                  | `outputs.server == 'true' && event == 'pull_request'`            |
| `e2e-lint`, `e2e-format-check`                                                                                                                                                                    | `outputs.e2e == 'true' && event == 'pull_request'`               |
| `validate-pipeline`                                                                                                                                                                               | `outputs.workflows == 'true' && event == 'pull_request'`         |
| `root-manifest-guard`                                                                                                                                                                             | `outputs.shared == 'true' && event == 'pull_request'`            |
| `eslint-v10-advisory`†                                                                                                                                                                            | `event == 'pull_request' && (client\|\|server\|\|e2e\|\|shared)` |
| `feature-flags-guard`, `openspec-validate`, `docs-validation`                                                                                                                                     | `event == 'pull_request'`                                        |

† = advisory (`continue-on-error: true` or excluded from the aggregator `needs`).

#### Substage 2C — Security

| Job                         | needs            | `if` condition                                      |
| --------------------------- | ---------------- | --------------------------------------------------- |
| `dependency-review`†        | —                | `pull_request`                                      |
| `secrets`                   | —                | `pull_request \|\| merge_group`                     |
| `scancode-license-pr-diff`  | —                | `pull_request`                                      |
| `lockfile-audit`            | `repo-discovery` | `pull_request && (manifests \|\| lockfile changed)` |
| `checkov-iac`               | `repo-discovery` | `pull_request`                                      |
| `containerfile-lint`        | `repo-discovery` | `pull_request`                                      |
| `actionlint-advisory`       | `repo-discovery` | `pull_request`                                      |
| `zizmor-advisory`           | `repo-discovery` | `pull_request`                                      |
| `typosquat-guarddog`        | `repo-discovery` | `pull_request && manifests changed`                 |
| `security-exceptions-check` | `repo-discovery` | `pull_request`                                      |

† `dependency-review` is **excluded** from `prebuild-security-complete.needs` (commented
out, line 5556) and carries job-level `continue-on-error: true` (line 1681) — advisory in
practice (see §9, issue 4).

#### Substage 2D — Unit testing / tier-1 tests

| Job                       | needs              | `if` condition                                               |
| ------------------------- | ------------------ | ------------------------------------------------------------ |
| `test-unit-client`        | `repo-discovery`   | `outputs.client == 'true' \|\| outputs.shared == 'true'`     |
| `test-unit-server`        | `repo-discovery`   | `outputs.server == 'true' \|\| outputs.shared == 'true'`     |
| `client-coverage`         | `test-unit-client` | `!cancelled() && needs.test-unit-client.result != 'skipped'` |
| `server-coverage`         | `test-unit-server` | `!cancelled() && needs.test-unit-server.result != 'skipped'` |
| `property-tests`          | `repo-discovery`   | `client \|\| server \|\| shared`                             |
| `test-integration-narrow` | `repo-discovery`   | `server \|\| shared`                                         |
| `snapshot-update-gate`    | `repo-discovery`   | _(none)_                                                     |
| `client-snapshot-size`    | `repo-discovery`   | `client && event == 'pull_request'`                          |
| `coverage-floor-guard`    | —                  | `pull_request`                                               |
| `coverage-full-gate`      | —                  | `pull_request \|\| merge_group`                              |

> Note: `test-integration` / `test-smoke` are **Stage 4** jobs despite the "Prebuild
> Tests" naming of the unit jobs (explicit comment at line 663).

#### Stage 2 aggregators

| Aggregator                            | `name` (ruleset-frozen)      | needs                                                                                                                                                                                               | `if`                                    | Verdict style                                                                         |
| ------------------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------- |
| `prebuild-governance-complete` (5414) | Prebuild Governance Complete | toolchain-verify, verify-signatures, commit-lint, dco, sast, config-drift                                                                                                                           | `always()`                              | **Lenient**: fails only on `failure`/`cancelled` (skipped passes)                     |
| `prebuild-quality-complete` (5463)    | Prebuild Quality Complete    | repo-discovery + ~24 quality jobs                                                                                                                                                                   | `vars.CI_MINIMAL != 'true' && always()` | Strict (script `quality-aggregator-verdict.mjs`: failure/cancelled/unauthorized skip) |
| `prebuild-security-complete` (5547)   | Prebuild Security Complete   | secrets, scancode, lockfile-audit, checkov, containerfile-lint, actionlint, zizmor, typosquat, security-exceptions (9)                                                                              | `vars.CI_MINIMAL != 'true' && always()` | Strict, with event/path skip authorization (inline jq)                                |
| `prebuild-tests-complete` (5668)      | Prebuild Tests Complete      | test-unit-client, test-unit-server, client-coverage, server-coverage, property-tests, snapshot-update-gate, client-snapshot-size, coverage-floor-guard, coverage-full-gate, test-integration-narrow | `vars.CI_MINIMAL != 'true' && always()` | Fails only on `failure`/`cancelled` (skipped passes)                                  |

### Stage 3 — BUILD

| Job                     | needs                                           | `if`                                                                                                                                                                                                 | What it does                                                                                                                                                                               |
| ----------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `client-build` (3551)   | repo-discovery + **all 4 prebuild aggregators** | `always() && (client \|\| shared) && prebuild-governance.result == 'success' && prebuild-quality.result == 'success' && prebuild-security.result == 'success' && prebuild-tests.result == 'success'` | Source-level `vite build`, uploads `client-dist` artifact                                                                                                                                  |
| `server-build` (3584)   | same 5                                          | same compound `if`                                                                                                                                                                                   | `tsc -p apps/server/tsconfig.build.json` + clean-tree check                                                                                                                                |
| `build` (3929)          | `repo-discovery`                                | `server \|\| shared \|\| client` (path-scoped)                                                                                                                                                       | **`uses: ./.github/workflows/build.yml`** — runs the whole Docker pipeline inline in the ci.yml run (Opción B, no cross-workflow polling)                                                  |
| `build-complete` (5719) | repo-discovery, client-build, server-build      | `always()`                                                                                                                                                                                           | **Strict**: failure/cancelled/skip unauthorized (path-scoped authorization from `repo-discovery` outputs; also authorizes skip when `CI_MINIMAL=true`). Display name: **`Build Complete`** |

### Stage 4 — POST-BUILD / INTEGRATE

| Job                             | needs                                                                                           | `if` condition                                                                                                    | Consumes which build?                                                                |
| ------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `test-integration` (3632)       | `repo-discovery`                                                                                | `server \|\| shared`                                                                                              | **Neither** (source-level, Postgres service)                                         |
| `test-smoke` (3852)             | `repo-discovery`                                                                                | `server \|\| shared`                                                                                              | **Neither** (source-level)                                                           |
| `image-boot-smoke` (3958)       | `repo-discovery`, **`build`**                                                                   | `server \|\| shared` (default `success()` gating ⇒ skipped if `build` fails/skips)                                | **`build`** (ci.yml inline Docker build; downloads `transfer-package` from same run) |
| `image-secret-scan` (4090)      | `repo-discovery`, **`build`**                                                                   | `server \|\| shared`                                                                                              | **`build`**                                                                          |
| `container-hardening` (4153)    | `repo-discovery`, **`build`**                                                                   | `(server \|\| shared) && needs.build.result == 'success'`                                                         | **`build`**                                                                          |
| `zap-baseline` (4234)           | `repo-discovery`, **`build`**                                                                   | `server \|\| shared`                                                                                              | **`build`**                                                                          |
| `contract-pact-consumer` (4375) | `repo-discovery`                                                                                | `client \|\| shared`                                                                                              | **Neither**                                                                          |
| `contract-pact` (4416)          | `repo-discovery`, **`build`**                                                                   | `server \|\| shared`                                                                                              | **`build`**                                                                          |
| `security-functional` (4560)    | `repo-discovery`                                                                                | `server \|\| shared`                                                                                              | **Neither**                                                                          |
| `schemathesis-blackbox` (4623)  | `repo-discovery`, **`build`**                                                                   | `(server \|\| shared) && needs.build.result == 'success'`                                                         | **`build`**                                                                          |
| `a11y-gate` (4801)              | `repo-discovery`, **`build-complete`**                                                          | `always() && (client \|\| shared) && needs.build-complete.result == 'success'`                                    | **`build-complete`** (ci.yml aggregator → `client-build`)                            |
| `visual-regression` (4863)      | `repo-discovery`, **`build-complete`**                                                          | same as `a11y-gate`                                                                                               | **`build-complete`**                                                                 |
| `e2e-critical` (4919)           | `repo-discovery`, **`build`**, **`build-complete`**                                             | `always() && (client \|\| shared) && needs.build.result == 'success' && needs.build-complete.result == 'success'` | **Both**                                                                             |
| `e2e` (5078)                    | `repo-discovery`                                                                                | **`false`** — permanently disabled ("change to true to re-enable")                                                | n/a                                                                                  |
| `client-sonarqube` (5159)       | `repo-discovery`, **`client-build`**, `test-unit-client`, `client-coverage`                     | `vars.SONAR_ENABLED == 'true' && !fork && (client \|\| shared)`                                                   | **`client-build`**                                                                   |
| `server-sonarqube` (5235)       | `repo-discovery`, **`server-build`**, `test-unit-server`, `server-coverage`, `test-integration` | `vars.SONAR_ENABLED == 'true' && !fork && (server \|\| shared)`                                                   | **`server-build`**                                                                   |

### Stage 4 aggregators

| Aggregator                           | `name`                      | needs                                                                                                                                                                        | `if`       | Verdict                                                                                                                                                                                                                           |
| ------------------------------------ | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `postbuild-tests-complete` (5776)    | Postbuild Tests Complete    | repo-discovery, **`build-complete`**, test-integration, test-smoke, image-boot-smoke, contract-pact-consumer, contract-pact, a11y-gate, visual-regression, e2e-critical, e2e | `always()` | Strict script `stage-aggregator-verdict.mjs postbuild-tests`; `e2e` (`if:false`) whitelisted in `DISABLED_JOBS`; skips of path-scoped jobs authorized when area out of scope **or when `build`/`build-complete` did not succeed** |
| `postbuild-security-complete` (5818) | Postbuild Security Complete | repo-discovery, **`build-complete`**, security-functional, schemathesis-blackbox, zap-baseline, image-secret-scan, container-hardening                                       | `always()` | Strict, `postbuild-security` mode (server/shared path scoping)                                                                                                                                                                    |
| `postbuild-analysis-complete` (5849) | Postbuild Analysis Complete | repo-discovery, **`build-complete`**, client-sonarqube, server-sonarqube                                                                                                     | `always()` | Strict, `postbuild-analysis` mode; skip authorized if `SONAR_ENABLED != true`, fork PR, or area out of scope                                                                                                                      |

### Root aggregator + guard

| Job                                                   | needs                                                                                                        | `if`                                                                                          |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `ci-complete` (5889) — display name **`CI Complete`** | 4 prebuild aggregators, `build-complete`, 3 postbuild aggregators, `zombie-workflow-guard`, `repo-discovery` | `vars.CI_MINIMAL != 'true' && always()` — strict (`stage-aggregator-verdict.mjs ci-complete`) |
| `zombie-workflow-guard` (5926)                        | `repo-discovery`                                                                                             | _(none)_ — asserts deleted workflows stay absent                                              |

Stages 5–11 (Artifact & Sign, Deploy Staging, Accept, Performance, Approval,
Deploy Production, Monitor) exist only as comments (lines 5321–5358) — not implemented
in ci.yml.

### build.yml jobs (invoked standalone AND via `workflow_call`)

| Job                                                 | needs                                                                                    | `if` / event scoping                                                                                           |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `build` (Compile Server)                            | —                                                                                        | all events                                                                                                     |
| `frontend-determinism`                              | —                                                                                        | all events                                                                                                     |
| `frontend-headers-smoke`                            | —                                                                                        | all events                                                                                                     |
| `image` (Docker + SBOM)                             | `build`                                                                                  | all events; **`push:` only when `event != 'pull_request'`**; GHCR login only when publishing                   |
| `attest`                                            | `image`                                                                                  | `push \|\| schedule` (skip authorized on PR/merge_group/dispatch)                                              |
| `artifact-content-validation`                       | `image`                                                                                  | all events                                                                                                     |
| `oci-labels-version-coherence`                      | `image`, `artifact-content-validation`                                                   | all events (registry-label step only when `!= pull_request`)                                                   |
| `image-layer-efficiency`                            | `image`                                                                                  | all events                                                                                                     |
| `trivy`                                             | `image`                                                                                  | `event != 'pull_request'` (skip authorized on PR)                                                              |
| `transfer-package`                                  | `image`, `artifact-content-validation`, `trivy`                                          | `always() && needs.artifact-content-validation.result == 'success'` (runs on PR with `partial: true` manifest) |
| `validate` (emulated stack boot)                    | `image`                                                                                  | `event != 'pull_request'` (skip authorized on PR)                                                              |
| `build-substage-complete`                           | build, frontend-determinism, frontend-headers-smoke, image, validate                     | `always()` — strict; `validate` skip authorized on PR                                                          |
| `build-security-complete`                           | image, attest, trivy, transfer-package                                                   | `always()` — strict; `trivy`/`attest` skips event-authorized                                                   |
| `build-quality-complete`                            | image, artifact-content-validation, oci-labels-version-coherence, image-layer-efficiency | `always()` — strict, **no skips authorized**                                                                   |
| `build-complete` → **`Build Complete (build.yml)`** | the 3 sub-aggregators                                                                    | `always()` — strict                                                                                            |

---

## 3. Build types: which build runs where?

There are effectively **four** build-ish jobs:

1. **`build` (build.yml, standalone)** — Docker image compile (`tsc` + `docker/build-push-action`) + SBOM, gates G1/G2. Triggers: `pull_request`, `push` (main + tags), `merge_group`, `workflow_dispatch`, `schedule`, `workflow_call`.
2. **`build` (ci.yml, reusable call)** — the _same_ build.yml pipeline executed inline inside the ci.yml run so postbuild jobs can download `transfer-package` with `actions/download-artifact` (no polling). Triggered by ci.yml's events only, path-scoped to `server || shared || client`.
3. **`client-build` / `server-build` (ci.yml)** — source-level builds (`vite build`, `tsc` emit) gated behind all four prebuild aggregators. ci.yml events only.
4. **Docker-side sub-builds inside build.yml** (`artifact-content-validation`, `image-layer-efficiency` re-export the image tar from GHA cache).

### Which build runs in PR?

**All of them.** On a `pull_request` to `main`:

- `build.yml` runs **standalone** (build → image → transfer-package; `attest`/`trivy`/`validate` skipped as PR-unauthorized; image built but **not pushed**).
- `ci.yml` runs and its `build` job **re-invokes build.yml** (`workflow_call`) in the same run → the Docker pipeline executes **a second time** for the same commit (GHA layer cache `scope=server-image` shared, but the workflow and jobs run twice).
- `ci.yml` `client-build` / `server-build` run after the four prebuild aggregators report `success`.

### Which build runs on merge?

Two different "merge" moments:

- **Merge queue (`merge_group`)**: both workflows run. ci.yml runs the full pipeline (repo-discovery resolves _all_ scopes to `true` → full test suite; inline `build` + `client-build`/`server-build` + postbuild + `CI Complete`). build.yml also runs standalone (its own `Build Complete (build.yml)` check stays pending otherwise).
- **Push to `main` (after merge lands)**: **only build.yml** — ci.yml has no `push` trigger, so `client-build`, `server-build`, tests, and `CI Complete` do **not** run on main. On main the image is published (`push: true`), `attest` and `trivy` and `validate` run (they are `push`/`!= pull_request` scoped).
- **`schedule`** (Mon 03:30 UTC): only build.yml — weekly image rebuild with `no-cache-filters: base` (OS package refresh) + full scan/attest.

### Which build do postbuild jobs depend on?

Split three ways (see table in §2, Stage 4):

- **On `build` (Docker, ci.yml inline call)**: `image-boot-smoke`, `image-secret-scan`, `container-hardening`, `zap-baseline`, `contract-pact`, `schemathesis-blackbox`, `e2e-critical` — they consume the `transfer-package` artifact or validate the published image.
- **On `build-complete` (ci.yml aggregator over `client-build`/`server-build`)**: `a11y-gate`, `visual-regression`, `e2e-critical`, and _all three_ postbuild aggregators (`postbuild-tests/security/analysis-complete`).
- **On `client-build`/`server-build` directly**: `client-sonarqube`, `server-sonarqube`.
- **On neither (only `repo-discovery`)**: `test-integration`, `test-smoke`, `contract-pact-consumer`, `security-functional` — they run in parallel with Stage 2 despite their "Postbuild" names.

> **Important nuance:** the postbuild aggregators depend on **ci.yml's `build-complete`**
> (source builds), **not** on build.yml's `build-complete`. Their dependency on the Docker
> pipeline is _indirect_ — through members like `image-boot-smoke` that `needs: build`.

---

## 4. Aggregator inventory

| Aggregator                                                           | Workflow  | Aggregates                                                                               | Gate style                                                         |
| -------------------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `prebuild-governance-complete`                                       | ci.yml    | 6 governance jobs                                                                        | lenient (failure/cancelled only)                                   |
| `prebuild-quality-complete`                                          | ci.yml    | repo-discovery + ~24 quality jobs                                                        | strict script, CI_MINIMAL-gated                                    |
| `prebuild-security-complete`                                         | ci.yml    | 9 security jobs                                                                          | strict script, event/path skip auth, CI_MINIMAL-gated              |
| `prebuild-tests-complete`                                            | ci.yml    | 10 tier-1 test jobs                                                                      | failure/cancelled only, CI_MINIMAL-gated                           |
| `build-substage-complete`                                            | build.yml | build, frontend-determinism, frontend-headers-smoke, image, validate                     | strict (`build-substage` mode; `validate` skip authorized on PR)   |
| `build-security-complete`                                            | build.yml | image, attest, trivy, transfer-package                                                   | strict (`build-security`; `trivy`/`attest` event-authorized skips) |
| `build-quality-complete`                                             | build.yml | image, artifact-content-validation, oci-labels-version-coherence, image-layer-efficiency | strict (`build-quality`; no skips authorized)                      |
| `build-complete` **(build.yml)** — name `Build Complete (build.yml)` | build.yml | the 3 build.yml sub-aggregators                                                          | strict                                                             |
| `build-complete` **(ci.yml)** — name `Build Complete`                | ci.yml    | repo-discovery, client-build, server-build                                               | strict (path + CI_MINIMAL skip auth)                               |
| `postbuild-tests-complete`                                           | ci.yml    | build-complete + 9 test members (`e2e` whitelisted as permanently disabled)              | strict script                                                      |
| `postbuild-security-complete`                                        | ci.yml    | build-complete + 5 security members                                                      | strict script                                                      |
| `postbuild-analysis-complete`                                        | ci.yml    | build-complete + 2 SonarQube members                                                     | strict script (SONAR/fork/path auth)                               |
| `ci-complete`                                                        | ci.yml    | 4 prebuild + `build-complete` + 3 postbuild + `zombie-workflow-guard` + `repo-discovery` | strict script, CI_MINIMAL-gated                                    |

Topology: **aggregator-of-aggregators** in build.yml (3 sub-aggregators → 1 global), and
a **two-level** topology in ci.yml (4 prebuild sub-aggregators + build + 3 postbuild
sub-aggregators → `CI Complete`).

---

## 5. Event scoping summary

### ci.yml events: `pull_request` | `merge_group` | `workflow_dispatch` (no push, no schedule)

| Scope                                                                         | Jobs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| All 3 events (no job-level `if`, or path-scoped via `repo-discovery` outputs) | `repo-discovery`, `toolchain-verify`, `commit-lint`, `dco`, `config-drift`, `zombie-workflow-guard`, `test-unit-client/server`, `client/server-coverage`, `property-tests`, `test-integration-narrow`, `snapshot-update-gate`, `test-integration`, `test-smoke`, `build` (reusable), `image-boot-smoke`, `contract-pact-consumer`, `security-functional`, aggregators                                                                                                                                                          |
| `pull_request \|\| merge_group`                                               | `verify-signatures`, `secrets`, `coverage-full-gate`                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `pull_request` only                                                           | `sast`, `coverage-floor-guard`, `dependency-review`, `scancode-license-pr-diff`, `lockfile-audit`, `checkov-iac`, `containerfile-lint`, `actionlint-advisory`, `zizmor-advisory`, `typosquat-guarddog`, `security-exceptions-check`, all `client-*`/`server-*` quality jobs, `frontend-budgets`, `bundle-analysis`, `frontend-sourcemaps-hygiene`, `e2e-lint/format`, `eslint-v10-advisory`, `validate-pipeline`, `root-manifest-guard`, `feature-flags-guard`, `openspec-validate`, `docs-validation`, `client-snapshot-size` |
| `always() + result checks`                                                    | `a11y-gate`, `visual-regression`, `e2e-critical`, `transfer-package` (build.yml), all aggregators                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `vars`-gated                                                                  | `client-sonarqube`, `server-sonarqube` (`SONAR_ENABLED`); `prebuild-quality/security/tests`, `ci-complete` (`CI_MINIMAL != 'true'`)                                                                                                                                                                                                                                                                                                                                                                                            |
| Permanently off                                                               | `e2e` (`if: false`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

Behavioral notes:

- On `merge_group` / `workflow_dispatch`, `repo-discovery` resolves **every scope to `true`** (full suite) because there is no PR diff — the path-scoping only applies to `pull_request`.
- The PR-only jobs skipping on `merge_group` is _authorized_ by the strict aggregators (event-scoped skip rules in `stage-aggregator-verdict.mjs`), except `secrets`, which must run in the merge queue.

### build.yml events: `pull_request` | `push` | `merge_group` | `workflow_dispatch` | `schedule` | `workflow_call`

| Scope                                                       | Jobs                                                                                                                                                                                           |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| All events                                                  | `build`, `frontend-determinism`, `frontend-headers-smoke`, `image`, `artifact-content-validation`, `oci-labels-version-coherence`, `image-layer-efficiency`, `transfer-package`, 4 aggregators |
| `push \|\| schedule`                                        | `attest`                                                                                                                                                                                       |
| `!= pull_request` (i.e. push/schedule/merge_group/dispatch) | `trivy`, `validate`                                                                                                                                                                            |
| Step-level `!= pull_request`                                | GHCR login, `push:` of the image, cache-write, OCI-label registry verification, determinism gate                                                                                               |

---

## 6. Dependency graph (text)

```
════════════════ ci.yml (pull_request | merge_group | workflow_dispatch) ════════════════

repo-discovery  (path filter; all-true on merge_group/workflow_dispatch)
│
├─► STAGE 2 PREBUILD
│   ├─ 2A governance: toolchain-verify · verify-signatures · commit-lint · dco · sast · config-drift
│   │      └─► prebuild-governance-complete ─────────────┐
│   ├─ 2B quality: client-* · server-* · e2e-lint/format · db-contract · api-* ·            │
│   │      validate-pipeline · root-manifest-guard · feature-flags-guard ·                 │
│   │      openspec-validate · docs-validation · frontend-budgets                          │
│   │      └─► prebuild-quality-complete ─────────────────┤                                │
│   ├─ 2C security: secrets · scancode · lockfile-audit · checkov · containerfile-lint ·   │
│   │      actionlint · zizmor · typosquat · security-exceptions  (dependency-review: out)  │
│   │      └─► prebuild-security-complete ────────────────┤                                │
│   └─ 2D tests: test-unit-client/server · client/server-coverage · property-tests ·        │
│          snapshot gates · coverage guards · test-integration-narrow                      │
│          └─► prebuild-tests-complete ───────────────────┤                                │
│                                                        │                                │
├─► STAGE 3 BUILD                                    (all 4 must be `success`)             │
│   ├─ client-build ◄────────────────────────────────────┴────────────────────────────────┘
│   ├─ server-build ◄──── (same compound if: 4 aggregators success + path scope)
│   ├─ build  = uses ./build.yml  (path-scoped: server|shared|client)
│   └─ build-complete (ci.yml, "Build Complete") ◄── repo-discovery + client-build + server-build
│
├─► STAGE 4 POSTBUILD
│   ├─ needs ONLY repo-discovery (parallel with Stage 2!):
│   │     test-integration · test-smoke · contract-pact-consumer · security-functional
│   ├─ needs build (Docker):
│   │     image-boot-smoke · image-secret-scan · container-hardening · zap-baseline ·
│   │     contract-pact · schemathesis-blackbox
│   ├─ needs build-complete (source builds):
│   │     a11y-gate · visual-regression
│   ├─ needs build + build-complete:  e2e-critical
│   ├─ needs client-build/server-build + tests:  client-sonarqube · server-sonarqube
│   └─ e2e: if:false (permanently skipped, whitelisted)
│
├─► postbuild-tests-complete     ◄── build-complete + 9 test members   (always())
├─► postbuild-security-complete  ◄── build-complete + 5 security members (always())
├─► postbuild-analysis-complete  ◄── build-complete + 2 sonar members   (always())
│
└─► ci-complete ("CI Complete")  ◄── 4 prebuild aggregators + build-complete +
                                     3 postbuild aggregators + zombie-workflow-guard +
                                     repo-discovery   [CI_MINIMAL != true && always()]

════════════════ build.yml (standalone + workflow_call) ════════════════

build ──► image ──┬──► attest*            (push|schedule)
                  ├──► trivy* ──► transfer-package ◄── image + artifact-content-validation
                  ├──► validate*          (!= pull_request)
                  ├──► artifact-content-validation ──► oci-labels-version-coherence
                  └──► image-layer-efficiency
frontend-determinism · frontend-headers-smoke (parallel, no image dependency)

build-substage-complete   ◄── build + frontend-determinism + frontend-headers-smoke + image + validate*
build-security-complete   ◄── image + attest* + trivy* + transfer-package
build-quality-complete    ◄── image + artifact-content-validation + oci-labels + image-layer-efficiency
build-complete ("Build Complete (build.yml)") ◄── the 3 sub-aggregators
* = event-scoped skip, authorized by stage-aggregator-verdict.mjs
```

---

## 7. Direct answers

### Q1 — Which build runs in PR?

**All four.** On a PR: `build.yml` runs standalone (Docker pipeline, image not pushed),
`ci.yml` re-invokes `build.yml` inline via `workflow_call` (second Docker execution of the
same commit, same-run artifacts), and `ci.yml` runs `client-build` + `server-build`
(source-level) once all four prebuild aggregators succeed. The standalone build.yml
supplies the `Build Complete (build.yml)` check; ci.yml's `Build Complete` covers
`client-build`/`server-build`.

### Q2 — Which build runs on merge?

- **Merge queue (`merge_group`)**: the full ci.yml pipeline (inline `build` +
  `client-build`/`server-build` + postbuild + `CI Complete`) **plus** standalone
  build.yml.
- **Push to `main`**: **only build.yml** (image publish + attest + trivy + validate).
  ci.yml — and therefore `client-build`/`server-build` — never runs on `push`.
- **`schedule`**: only build.yml (weekly rebuild).

### Q3 — Which build do postbuild jobs depend on?

Mixed, by design:

- Docker-artifact jobs depend on **`build`** (ci.yml's inline reusable call of build.yml):
  `image-boot-smoke`, `image-secret-scan`, `container-hardening`, `zap-baseline`,
  `contract-pact`, `schemathesis-blackbox`, `e2e-critical`.
- UI/aggregate jobs depend on **`build-complete` (ci.yml)** — the aggregator of
  `client-build`/`server-build`: `a11y-gate`, `visual-regression`, `e2e-critical`, and all
  three postbuild aggregators (which thereby gate `CI Complete` on the source builds).
- SonarQube jobs depend directly on **`client-build` / `server-build`**.
- `test-integration`, `test-smoke`, `contract-pact-consumer`, `security-functional`
  depend on **neither build** — only `repo-discovery`.
- **No postbuild job depends on build.yml's own `build-complete`**; that job only feeds
  the standalone `Build Complete (build.yml)` check.

---

## 8. Inconsistencies & potential issues

1. **`build.yml` executes twice per PR (by design, but costly).** It has its own
   `pull_request` trigger _and_ ci.yml's `build` job calls it via `workflow_call`. The
   Docker build, SBOM generation, CST export, and dive export therefore run twice per PR
   (mitigated only by the shared GHA layer cache). The header comment (build.yml lines
   76–84) declares this intentional ("los triggers standalone se mantienen… Build Complete
   required check"), but it doubles PR runner minutes for the image lane.

2. **Stale/contradictory header comment in build.yml (lines 35–42).** It claims
   `` `build-complete` vive AQUÍ (build.yml), no en ci.yml `` and that ci.yml's
   `build-complete` "cubre Stage 1+2". In reality ci.yml _does_ define `build-complete`
   (line 5719, display name `Build Complete`) and it covers **Stage 3**
   (`client-build`/`server-build`). The comment predates change `ci-build-gates`.

3. **Three conflicting claims about ruleset binding.** (a) ci.yml line 5877:
   "RULESET-REQUIRED CHECK: ruleset 21227644 binds `CI Complete` as the sole required
   status check"; (b) ci.yml line 5894: `CI Complete` "NO es required check del ruleset
   (ese es `Prebuild Governance Complete`)"; (c) `frontend-budgets` comment (line 2726):
   API-verified 2026-12-06 — required checks are `Governance: PR Body Lint`,
   `Prebuild Governance Complete`, `Prebuild Security Complete` (neither `CI Complete` nor
   `Prebuild Quality Complete` required). Only one can be true; the doc comments should be
   reconciled against the live ruleset before relying on `CI Complete` as the merge gate.

4. **`dependency-review` code vs. comment contradiction.** Job-level
   `continue-on-error: true` (line 1681) but the closing comment (line 1730) asserts
   "Job-level continue-on-error: false (default) — failures block the check". It is also
   excluded from `prebuild-security-complete.needs`. Net effect: dependency/license
   review is advisory and never blocks — the comment is misleading.

5. **Stage 4 header overstates ordering.** "STAGE 4: POST-BUILD — INTEGRATE (requieren
   artifact compilado)" (line 3625), yet `test-integration`, `test-smoke`,
   `contract-pact-consumer`, and `security-functional` `needs: repo-discovery` only and
   consume no build artifact — they run concurrently with Stage 2. "Postbuild" is a naming
   convention for those four, not an enforced phase; a prebuild red does not stop them.

6. **`if: false` permanently disabled job (`e2e`) still sits in
   `postbuild-tests-complete.needs`.** Handled explicitly via the `DISABLED_JOBS`
   whitelist in `stage-aggregator-verdict.mjs` (line 71), so it is safe — but any new
   permanently-disabled job must be added there too, or the aggregator goes red.

7. **Mixed skip-check idioms in Stage 4.** `container-hardening` and
   `schemathesis-blackbox` use `if: (…) && needs.build.result == 'success'` **without**
   `always()` — the result check is redundant (default `success()` gating already implies
   it), whereas `e2e-critical` uses the explicit `always() && … result == 'success'`
   pattern. Harmless today, but two styles invite drift if someone later adds `always()`
   to only one of them (which would change skip propagation semantics).

8. **Aggregator strictness is not uniform.** `prebuild-governance-complete` and
   `prebuild-tests-complete` fail only on `failure`/`cancelled` (any `skipped` passes),
   while quality/security/postbuild/build aggregators are strict (unauthorized `skipped`
   fails). Consequence: a governance member (e.g. `sast` on `merge_group`,
   `verify-signatures` on `workflow_dispatch`) can be silently skipped without tinting its
   aggregator — intentional for event scoping, but a genuine failure-to-skip regression in
   those members would not be caught by the aggregator.

9. **`CI_MINIMAL` bypass surface.** With `vars.CI_MINIMAL = 'true'`,
   `prebuild-quality/security/tests` and `CI Complete` are skipped entirely, and
   `build-complete` (ci.yml) authorizes the resulting `client-build`/`server-build`
   skips. `prebuild-governance-complete`, the postbuild aggregators, and the ci.yml
   `build` (Docker) job are _not_ CI_MINIMAL-gated — so minimal mode still runs the Docker
   pipeline and all Stage 4 jobs whose `if` doesn't depend on a skipped aggregator.
   Governance remains enforced (by design per line 5415), but "minimal" is only partial.

10. **Two different jobs named `build-complete` in one pipeline.** Same job id
    (`build-complete`), different workflows, different display names
    (`Build Complete` vs `Build Complete (build.yml)`), different members. Any future
    ruleset binding or `needs` reference must be written against the right workflow — the
    name collision is the most likely source of future misconfiguration.

---

## 9. Sources

- `.github/workflows/ci.yml` (5,955 lines — read in full across sections)
- `.github/workflows/build.yml` (1,578+ lines — read in full across sections)
- `scripts/ci/stage-aggregator-verdict.mjs` (skip-authorization rules, lines 60–269)
