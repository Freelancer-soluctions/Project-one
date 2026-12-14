# Change: cd-stage6-feature-flags-init

## Why

Stage 6 includes "Feature flag init (Unleash/LaunchDarkly — flags OFF)". Today the repo has no feature flag code at all (confirmed by grep over `apps/`). Without flags, it is impossible to deploy code "off" and activate progressively, or to kill-switch a problematic feature quickly.

## What Changes

- **Provider decision record**: LaunchDarkly Developer tier (SaaS, 1 project/3 envs/5 service connections/1k MAU client-side — covers dev/staging/prod) vs Unleash OSS (AGPL, self-hosted, 1 project/2 envs/5k flags, no prod; PAYG for more envs). Recommendation: LaunchDarkly if SaaS is acceptable; Unleash if self-hosted is required. Consider OpenFeature as the SDK abstraction (§46.4 of `ci-cd-pipeline-empresarial.md` recommends vendor-neutral) to keep the provider choice reversible.
- (REMOVED) Delta spec `specs/feature-flags/spec.md` — descoped under `skip_specs: true`; contract lives in docs/ci-cd/stage-6-deploy-staging-adjusted.md. Flag semantics (default OFF, fail-closed init, env-scoped evaluation, both-path testable) are documented in the Decision record and tasks.
- **SDK dependencies + fail-closed init** in `apps/server/src/bin/index.ts` (server) and `apps/client/src/main.jsx` (client): default OFF on init error or unreachable provider; never block boot.
- **Secrets/env wiring**: server SDK key as GitHub Environment secret (coordinate with C1 `STAGING_*` pattern and C7 `cd-stage6-secrets-config`); client env ID documented as public; env-scoped config per dev/staging/prod.
- **Provider-side config**: create project/environments with all flags OFF. If Unleash OSS chosen → hosting task (dependency on C5 `cd-stage6-iac-terraform`).
- **CI both-path test**: matrix ON/OFF per §46.9 of `ci-cd-pipeline-empresarial.md`; flag-expiry check.
- **Docs**: lifecycle (create → activate → measure → cleanup), naming convention, flag types (release/experiment/ops/permission), expiry/owner rule (>30 days → alert, >60 days → auto-PR).

## Non-Goals (scope boundary)

- Progressive rollout / canary-by-flag → Stage 10.
- Kill-switch wiring into runbooks → Stage 10 / observability.
- Flag-as-code GitOps → future change.
- Hosting Unleash OSS → C5 `cd-stage6-iac-terraform` (conditional).
- Progressive delivery strategies (canary/blue-green) → Stage 10.

## Impact

- Affected specs: none (`skip_specs: true` — operational change; flag semantics documented in the Decision record and tasks. The earlier "new capability `feature-flags`" claim is retracted.)
- Affected code: `apps/server/src/bin/index.ts`, `apps/client/src/main.jsx`, `apps/server/package.json`, `apps/client/package.json`
- Esfuerzo: **M** (medium)
- Bloqueante para: ninguno (paralelo a C1 para LaunchDarkly; condicional a C5 para Unleash OSS)

## Dependencies

- C1 (`cd-stage6-pipeline-activation`) — for staging verification (recommended, not blocking for LaunchDarkly path).
- C5 (`cd-stage6-iac-terraform`) — conditional: only if Unleash OSS is chosen (hosting).
- C7 (`cd-stage6-secrets-config`) — for server SDK key injection pattern (coordinate, not block).

## Decisions (provider choice)

| Criterion           | LaunchDarkly Developer | Unleash OSS              |
| ------------------- | ---------------------- | ------------------------ |
| Cost                | Free                   | Free (self-hosted)       |
| Environments        | 3 (dev/staging/prod)   | 2 (dev/staging, no prod) |
| Service connections | 5/month                | N/A (self-hosted)        |
| MAU (client-side)   | 1,000                  | Unlimited (self-hosted)  |
| Flags               | Unlimited              | 5,000/instance           |
| Data residency      | SaaS (off-prem eval)   | Self-hosted (on-prem)    |
| AGPL license        | No                     | Yes                      |
| Hosting burden      | None                   | Docker/ECS (→ C5)        |

**Recommendation:** LaunchDarkly Developer if SaaS is acceptable (covers 3 envs without hosting). Unleash OSS if self-hosted is required (accept 2-env limit or pay PAYG). Consider OpenFeature as SDK abstraction to keep choice reversible.

## Decisions (2026-12-11)

**Decidido:** implementar primero el contrato vendor-neutral y dejar el
proveedor enchufable; recomendar LaunchDarkly Developer cuando se contrate.

- Se implementa `FlagProvider` (`loadSnapshot(): Promise<unknown>`) en
  `apps/server/src/config/feature-flags.ts` y el equivalente en el cliente. Hoy
  el snapshot sale del entorno (`FEATURE_FLAGS` / `VITE_FEATURE_FLAGS`); un
  adaptador LaunchDarkly/Unleash/OpenFeature se pasa como `provider` sin tocar
  los call-sites. Decisión completa y tabla comparativa:
  `docs/ci-cd/stage-6-feature-flags.md` §2.
- **No se instala SDK todavía** (desviación de la tarea 3.1): sin cuenta ni
  claves añadiría dependencia y red al arranque sin aportar nada verificable.
  Se añadirá en el mismo change que cree el proyecto/entornos del proveedor.
- Unleash OSS queda condicionado a `cd-stage6-iac-terraform` (hosting); no se
  crea tarea de hosting hasta que se elija esa rama.

## skip_specs

`skip_specs: true` en `.openspec.yaml`: la capability `feature-flags` no
existe en `openspec/specs/` y este change crea la implementación, no un delta
funcional sobre una spec previa. Los requisitos (default OFF, fail-closed,
Evaluación por entorno, both-path testable) quedan documentados en
`docs/ci-cd/stage-6-feature-flags.md` y verificados por tests unitarios y por
el job `feature-flags-guard`; se promoverán a main spec en el change que
archive la capability.

## Risks

- SDK key leak in logs → mitigated by env-scoped evaluation and no secret logging.
- Flag default OFF regression → caught by both-path tests (ON/OFF).
- Provider outage → fail-closed (all flags default OFF, app still boots).

## Blocking from day 1

- Server must boot with SDK key absent (all flags default OFF).
- Both-path tests (flag ON and OFF) must pass in CI.
- Negative test: SDK error → all flags default OFF, app still boots.
