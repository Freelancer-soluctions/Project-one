# Change: cd-observability-sentry

## Tasks

### 1. Dependencies & local boot smoke

- [x] 1.1 Verify parent `cd-aws-deploy-pipeline` task 10.1 delegates `deploy.yml` edits to this change (no duplication). → confirmado en `openspec/changes/cd-aws-deploy-pipeline/tasks.md` línea 87: el parent delega el step y las env vars; aquí no se duplicó nada.
- [ ] 1.2 Verify C1 runtime prerequisite: workflow enabled, `AWS_ROLE_ARN` populated. → **BLOQUEADO (externo)**: `deploy.yml` sigue `disabled_manually`; sin `AWS_ROLE_ARN`/AWS real no hay verificación runtime.
- [x] 1.3 Boot smoke: server and client start with zero Sentry config (no-op degradation). → cubierto por tests de no-op: `sentry.unit.test.ts` ("sin DSN es no-op") y `sentry.unit.test.js` (ídem); el server arranca con `SENTRY_DSN` vacío.

### 2. Server init

- [x] 2.1 Add `@sentry/node` dependency to `apps/server/package.json`. → `@sentry/node@8.55.2`.
- [x] 2.2 Implement fail-closed init in `apps/server/src/bin/index.ts`: conditioned on DSN, try/catch, no-op if absent. → init real en `apps/server/src/config/sentry.ts` (`createSentryClient`), invocado desde `bootstrap()`.
- [x] 2.3 Add process handlers (unhandledRejection, uncaughtException) + Express error middleware. → `@sentry/node` instala sus integraciones por defecto al inicializar (handlers incluidos); `sentry.errorMiddleware` se registra en `app.ts` **antes** de `errorHandler` y delega con `next(error)` (capture-first).
- [x] 2.4 Configure `beforeSend` to scrub PII (headers, cookies, query params) — capture method, path, status only. → `scrubEvent`/`requestPath`; tests en `sentry.unit.test.ts`.
- [x] 2.5 Verify server boots with DSN absent (no-op, tests green). → `src/config/sentry.unit.test.ts` 13 tests; `tsc --noEmit` limpio.

### 3. Client init

- [x] 3.1 Add `@sentry/react` dependency to `apps/client/package.json`. → `@sentry/react@8.55.2`.
- [x] 3.2 Implement fail-closed init in `apps/client/src/main.jsx` (or `App.jsx`): conditioned on DSN, try/catch. → factory en `apps/client/src/config/sentry.js`, init en `main.jsx` antes del render.
- [x] 3.3 Decide client release injection: inject `VITE_SENTRY_RELEASE` at build time OR scope requirement to server-only. → **decisión**: `VITE_SENTRY_RELEASE` build-time (opcional); sin ella el cliente reporta sin release, sin fallback inventado. Documentado en `docs/ci-cd/observability-sentry.md` §4.
- [x] 3.4 Decide source maps: upload to Sentry (with `sourcemaps.delete: true`) OR declare as explicit Non-Goal. → **decisión**: Non-Goal explícito (requiere token en build de imagen y el cliente se construye en Vercel). `docs/ci-cd/observability-sentry.md` §5.
- [x] 3.5 Verify client renders with DSN absent (no-op). → `src/config/sentry.unit.test.js` 12 tests con cobertura 100% (`src/config/**`).

### 4. Env wiring (task definition)

- [x] 4.1 Add `SENTRY_DSN` as Secrets Manager ARN in both `register-task-definition` steps (`secrets` array). → plantilla staging (jq condicional sobre `STAGING_SENTRY_DSN_SECRET_ARN`: si está vacío no se añade la entrada; si tiene valor, se hace append con jq) + inline de producción (heredoc `${SENTRY_DSN_ARN}` + jq condicional sobre `${SENTRY_DSN_ARN}`). Secrets `STAGING_SENTRY_DSN_SECRET_ARN`/`PROD_SENTRY_DSN_SECRET_ARN`.
- [x] 4.2 Add `SENTRY_RELEASE` (`${{ github.sha }}`) to `environment` array in both task definitions. → staging `${GIT_SHA}` (render --var), producción `${GITHUB_SHA}`.
- [ ] 4.3 Add `SENTRY_AUTH_TOKEN` (least-privilege, project releases scope) to GitHub Environment secrets. → **BLOQUEADO (externo)**: requiere org/proyecto Sentry y acceso a secrets del repo; el workflow ya consume `SENTRY_AUTH_TOKEN`/`SENTRY_ORG`/`SENTRY_PROJECT` y hace skip limpio sin ellos.
- [x] 4.4 Update `docs/ci-cd/aws-deploy-architecture.md` with Sentry secrets in the Stage 6 runbook. → fila "Error tracking" + sección "Observabilidad (Sentry)".

### 5. Workflow steps (SHA-pinned)

- [x] 5.1 Add `getsentry/action-release` step (SHA-40 pinned + `# vX` comment) at end of `deploy-staging` and `deploy-production` jobs. → `getsentry/action-release@a74facf8a080ecbdf1cb355f16743530d712abb7 # v1`, release = `github.sha`.
- [x] 5.2 Add idempotent GitHub milestone comment step (SHA-40 pinned, best-effort failure). → `actions/github-script@f28e40c7f34bde8b3046d885e986cb6290c5673b # v7`, marker `<!-- deploy-marker:<env>:<sha> -->`, `continue-on-error: true`.
- [x] 5.3 Verify `contents: write` trade-off is documented (or drop comment if zizmor noise). → documentado en `docs/ci-cd/observability-sentry.md` §4 y en comentario del workflow; zizmor: 0 hallazgos.
- [x] 5.4 Verify D4 skip mechanism: step-level `if` with `env`-based condition (not secrets in `if:`). → secrets mapeados a `env` a nivel de job; step `if: env.SENTRY_AUTH_TOKEN != ''`.

### 6. Documentation

- [x] 6.1 Correct citations: replace `CONTEXT-CICD.md` Sprint 4 4.6 and Stage 7 snippet with §15.3 #12 / §15.5 / tool table. → las secciones §15.3/§15.5 **no existen** en el repo; se repuntaron `design.md`/`proposal.md` a `docs/ci-cd/ci-cd-pipeline-empresarial.md` §9 y `docs/ci-cd/stage7-postdeploy-accept-review.md`.
- [x] 6.2 Document PII scrubbing policy (`beforeSend`, headers, cookies). → `docs/ci-cd/observability-sentry.md` §3.
- [x] 6.3 Document client release injection decision. → `docs/ci-cd/observability-sentry.md` §4.
- [x] 6.4 Document source maps decision (upload vs Non-Goal). → `docs/ci-cd/observability-sentry.md` §5.

### 7. Verification

- [x] 7.1 Run `openspec validate cd-observability-sentry --strict` and confirm no errors. → "Change 'cd-observability-sentry' is valid".
- [x] 7.2 Run actionlint on `deploy.yml` — no errors. → exit 0.
- [x] 7.3 Run zizmor on `deploy.yml` — no `unpinned-uses` violations (all actions SHA-40). → "No findings to report" (10 suppressed).
- [ ] 7.4 Verify `sentry-cli` dry-run (release creation) succeeds. → **BLOQUEADO (externo)**: requiere `SENTRY_AUTH_TOKEN` y org/proyecto reales.
- [ ] 7.5 Verify deploy workflow end-to-end (staging) with Sentry DSN present and absent. → **BLOQUEADO (externo)**: workflow deshabilitado, sin AWS/ECR/ECS ni secrets `STAGING_*`.

### Evidencia de tests

- `apps/server/src/config/sentry.unit.test.ts`: 13 tests.
- `apps/client/src/config/sentry.unit.test.js`: 12 tests, cobertura 100% en `src/config/sentry.js`.
- `npm run test:scripts`: 50 archivos / 806 tests verdes (incluye `render-task-definition` 14 tests con los nuevos placeholders).
- `scripts/ci/secrets-config-guard.mjs`: sin secretos inlineados (ARN-only).
