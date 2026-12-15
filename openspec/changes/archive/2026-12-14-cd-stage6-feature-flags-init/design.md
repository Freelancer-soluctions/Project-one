# Design: cd-stage6-feature-flags-init

## ADR-1: Vendor-neutral FlagProvider abstraction

**Decision:** Implement `FlagProvider` (`loadSnapshot(): Promise<unknown>`) in `apps/server/src/config/feature-flags.ts` and the equivalent in the client. Today the snapshot comes from env vars (`FEATURE_FLAGS` / `VITE_FEATURE_FLAGS`); a LaunchDarkly/Unleash/OpenFeature adapter is passed as `provider` without touching call-sites.

**Rationale:** Keeps the provider choice reversible. The SDK is not installed yet (no account/keys); adding it now would add a dependency and network on boot with nothing verifiable.

## ADR-2: Provider choice (LaunchDarkly vs Unleash)

**Decision:** Recommend LaunchDarkly Developer tier if SaaS is acceptable (3 envs, no hosting). Unleash OSS if self-hosted is required (2-env limit, AGPL, hosting via C5). OpenFeature as SDK abstraction to keep choice reversible.

**Rationale:** LaunchDarkly covers 3 envs without hosting burden. Unleash OSS requires self-hosting (→ C5 `cd-stage6-iac-terraform`) and has a 2-env limit. The table in the proposal documents the trade-offs.

## ADR-3: Fail-closed init (default OFF)

**Decision:** On SDK error or unreachable provider, all flags default OFF and the app still boots. Never block boot.

**Rationale:** A flag provider outage must not take down the application. Default OFF is the safe state.

## ADR-4: Env-scoped evaluation

**Decision:** Server SDK key as GitHub Environment secret (coordinate with C1 `STAGING_*` pattern and C7 `cd-stage6-secrets-config`). Client env ID documented as public. Env-scoped config per dev/staging/prod.

**Rationale:** Secrets and config are separate concerns. Client-side env ID is public by design (LaunchDarkly client-side SDK).

**Status (2026-12-13):** no provider account exists yet, so there is no secret to store today. The snapshot comes from `FEATURE_FLAGS` (public, environment-scoped). Task 4.1 stays blocked until the provider is chosen; the secret pattern is already defined in `docs/ci-cd/secrets-management.md` §8.

## ADR-5: CI both-path test

**Decision (2026-12-13, revised):** Both code paths (ON/OFF) are covered by the workspace unit tests, not by a workflow matrix. `feature-flags.unit.test.ts` and `feature-flags.unit.test.js` cover flag ON, flag OFF, broken JSON, provider error, provider timeout and non-object responses; those suites run inside `test-unit-server` and `test-unit-client`. The lifecycle gate is the `feature-flags-guard` job (registry names, types, owners, dates; >30 days → warning, >60 days → error for `release`/`experiment`).

**Rationale:** A second `npm ci` matrix run would duplicate suites that already cover both paths on every PR. The original decision (matrix per §46.9 of `ci-cd-pipeline-empresarial.md`) needs a real provider SDK: with only the env snapshot, an ON/OFF matrix adds CI cost and no extra coverage. The matrix comes with the change that installs the SDK (task 3.1).

## Threat Model

| Threat                      | Mitigation                                            |
| --------------------------- | ----------------------------------------------------- |
| SDK key leak in logs        | Env-scoped evaluation; no secret logging              |
| Flag default OFF regression | Both-path tests (ON/OFF) in CI                        |
| Provider outage             | Fail-closed (all flags default OFF, app boots)        |
| Unleash OSS hosting burden  | Conditional on C5 (hosting); not created until chosen |

## Rollback Plan

- Remove the `FlagProvider` and env wiring; app boots with all flags OFF (default).
- No data loss (feature flags are runtime config, not state).
