# Change: cd-stage6-feature-flags-init

## Tasks

### 1. Provider decision record

- [x] 1.1 Evaluate LaunchDarkly Developer vs Unleash OSS vs OpenFeature-wrapped (criteria: envs needed, SaaS data residency, AGPL, hosting cost). — Tabla criterio a criterio en `docs/ci-cd/stage-6-feature-flags.md` §2.
- [x] 1.2 Record decision in proposal.md with rationale (LaunchDarkly recommended if SaaS acceptable; Unleash if self-hosted required). — Sección "Decision record (2026-12-11)" de `proposal.md`: contrato vendor-neutral primero, LaunchDarkly recomendado, SDK diferido hasta tener cuenta.
- [x] 1.3 If Unleash OSS chosen: add hosting task (dependency on C5 `cd-stage6-iac-terraform`). — No aplica: se recomienda LaunchDarkly. La rama Unleash queda documentada como condicional a C5 en `proposal.md` §2 de la doc y no se crea tarea de hosting hasta elegirla.

### 2. Delta spec

- [ ] 2.1 Create `specs/feature-flags/spec.md` with ADDED requirements: flags default OFF; fail-closed init (SDK error/unreachable → all flags default OFF, app still boots); env-scoped evaluation; both-path testable. — No se crea: la capability `feature-flags` no existe en `openspec/specs/` (ver 2.2).
- [x] 2.2 Or add `skip_specs: true` with rationale if no behavioral spec change. — `.openspec.yaml` con `skip_specs: true`; rationale en `proposal.md` §skip_specs. El contrato vive en `docs/ci-cd/stage-6-feature-flags.md` §3 y en los tests.

### 3. SDK dependencies + fail-closed init

- [ ] 3.1 Add provider SDK to `apps/server/package.json` and `apps/client/package.json`. — Diferido consciente (documentado en `proposal.md` y doc §2): sin cuenta ni claves, un SDK añade dependencia y red al arranque sin nada verificable. El punto de enchufe (`FlagProvider`) ya existe.
- [x] 3.2 Implement fail-closed init in `apps/server/src/bin/index.ts`: default OFF on init error or unreachable provider; never block boot. — `initFeatureFlags()` (nunca lanza, timeout 2 s, proveedor caído/JSON roto → todo OFF) se ejecuta antes de escuchar y se expone con `app.set('featureFlags', …)`.
- [x] 3.3 Implement fail-closed init in `apps/client/src/main.jsx` (or `App.jsx`): default OFF on init error; never block render. — `initFeatureFlags()` al cargar `main.jsx`, antes del render; fachada `featureFlags` en `src/config/feature-flags.js`.
- [x] 3.4 Verify server boots with SDK key absent (all flags default OFF). — Test: `initFeatureFlags` sin `FEATURE_FLAGS` → `ready=false`, `isEnabled(...)===false`, warn `FEATURE_FLAGS is not set` (`feature-flags.unit.test.ts`).
- [x] 3.5 Verify client renders with SDK env ID absent (all flags default OFF). — Test: `initFeatureFlags()` sin `VITE_FEATURE_FLAGS` → `ready=false`, todo OFF, warn (`feature-flags.unit.test.js`).

### 4. Secrets / env wiring

- [ ] 4.1 Store server SDK key as GitHub Environment secret (coordinate with C1 `STAGING_*` pattern and C7). — Bloqueada: no hay proveedor ni clave todavía. Patrón ya definido en `docs/ci-cd/secrets-management.md` §8 (ARN → `secrets[].valueFrom`, execution role acotado); falta crear el secreto en el proveedor/AWS.
- [x] 4.2 Document client env ID as public (not a secret) in `docs/` or `.env.example`. — `apps/client/.env.example` (`VITE_FEATURE_FLAGS`, aviso de no poner secretos) y doc §3 (tabla de variables y regla SDK key vs env ID).
- [ ] 4.3 Configure env-scoped config per dev/staging/prod in the provider dashboard. — Bloqueada: requiere cuenta del proveedor.

### 5. Provider-side config

- [ ] 5.1 Create project in provider with environments dev/staging/prod. — Bloqueada: requiere cuenta (recomendación LaunchDarkly en `proposal.md`).
- [ ] 5.2 Create all initial flags with default value OFF. — Bloqueada por 5.1. El registro (`config/feature-flags.registry.json`) arranca sin flags: cada flag se añade con su entrada.
- [x] 5.3 Document the flag lifecycle: create → activate → measure → cleanup (>30 days → alert, >60 days → auto-PR). — Doc §4 (checklist) y §5 (ciclo de vida, 30/60 días y tipos que expiran).

### 6. CI both-path test

- [ ] 6.1 Add matrix workflow (ON/OFF) per §46.9 of `ci-cd-pipeline-empresarial.md` in `.github/workflows/`. — Desviación: los dos caminos se prueban en los tests unitarios de ambos workspaces (ON, OFF, JSON roto, proveedor caído/timeout), que ya corren en `test-unit-client`/`test-unit-server`; no se duplica la suite con una matriz de dos `npm ci`. Al integrar el SDK, la matriz ON/OFF se añadirá en ese change.
- [x] 6.2 Add flag-expiry check (detect flags >30 days without cleanup). — `scripts/ci/feature-flag-registry.mjs` + job `feature-flags-guard` (`ci.yml`, en `prebuild-quality-complete.needs` y registrado en `docs/learning/quality-policy.md` §2): warning >30 días, error >60 para release/experiment.
- [ ] 6.3 Verify both paths pass in CI. — Pendiente del primer PR: los 38 tests nuevos (11 del script + 15 server + 12 client) pasan en local; el job aún no ha corrido en Actions.

### 7. Documentation

- [x] 7.1 Document lifecycle: create → activate → measure → cleanup. — `docs/ci-cd/stage-6-feature-flags.md` §4–§5.
- [x] 7.2 Document naming convention (e.g., `FEATURE_<NAME>`). — Doc §4 y validación `^FEATURE_[A-Z0-9_]+$` del script.
- [x] 7.3 Document flag types (release/experiment/ops/permission) per §46.3. — Doc §4; `ops`/`permission` no expiran.
- [x] 7.4 Document expiry/owner rule (>30 days → alert, >60 days → auto-PR). — Doc §5; `owner` obligatorio validado por el job.

### 8. Verification

- [ ] 8.1 Verify flags evaluate OFF in staging with provider reachable. — Bloqueada: requiere entornos/AWS y proveedor.
- [ ] 8.2 Verify flags evaluate OFF in staging with provider unreachable (fail-closed). — Bloqueada: requiere staging. El caso está cubierto en unit tests (proveedor que lanza y timeout).
- [ ] 8.3 Verify both-path CI passes (ON and OFF). — Pendiente de la primera corrida del workflow (ver 6.3).
- [x] 8.4 (dedupe) Boot-without-SDK-key already covered by task 3.4; this slot now tracks the staging smoke follow-up (8.1).
