# Change: cd-observability-sentry

## Tasks

### 1. Dependencies & local boot smoke

- [ ] 1.1 Verify parent `cd-aws-deploy-pipeline` task 10.1 delegates `deploy.yml` edits to this change (no duplication).
- [ ] 1.2 Verify C1 runtime prerequisite: workflow enabled, `AWS_ROLE_ARN` populated.
- [ ] 1.3 Boot smoke: server and client start with zero Sentry config (no-op degradation).

### 2. Server init

- [ ] 2.1 Add `@sentry/node` dependency to `apps/server/package.json`.
- [ ] 2.2 Implement fail-closed init in `apps/server/src/bin/index.ts`: conditioned on DSN, try/catch, no-op if absent.
- [ ] 2.3 Add process handlers (unhandledRejection, uncaughtException) + Express error middleware.
- [ ] 2.4 Configure `beforeSend` to scrub PII (headers, cookies, query params) — capture method, path, status only.
- [ ] 2.5 Verify server boots with DSN absent (no-op, tests green).

### 3. Client init

- [ ] 3.1 Add `@sentry/react` dependency to `apps/client/package.json`.
- [ ] 3.2 Implement fail-closed init in `apps/client/src/main.jsx` (or `App.jsx`): conditioned on DSN, try/catch.
- [ ] 3.3 Decide client release injection: inject `VITE_SENTRY_RELEASE` at build time OR scope requirement to server-only.
- [ ] 3.4 Decide source maps: upload to Sentry (with `sourcemaps.delete: true`) OR declare as explicit Non-Goal.
- [ ] 3.5 Verify client renders with DSN absent (no-op).

### 4. Env wiring (task definition)

- [ ] 4.1 Add `SENTRY_DSN` as Secrets Manager ARN in both `register-task-definition` steps (`secrets` array).
- [ ] 4.2 Add `SENTRY_RELEASE` (`${{ github.sha }}`) to `environment` array in both task definitions.
- [ ] 4.3 Add `SENTRY_AUTH_TOKEN` (least-privilege, project releases scope) to GitHub Environment secrets.
- [ ] 4.4 Update `docs/ci-cd/aws-deploy-architecture.md` with Sentry secrets in the Stage 6 runbook.

### 5. Workflow steps (SHA-pinned)

- [ ] 5.1 Add `getsentry/action-release` step (SHA-40 pinned + `# vX` comment) at end of `deploy-staging` and `deploy-production` jobs.
- [ ] 5.2 Add idempotent GitHub milestone comment step (SHA-40 pinned, best-effort failure).
- [ ] 5.3 Verify `contents: write` trade-off is documented (or drop comment if zizmor noise).
- [ ] 5.4 Verify D4 skip mechanism: step-level `if` with `env`-based condition (not secrets in `if:`).

### 6. Documentation

- [ ] 6.1 Correct citations: replace `CONTEXT-CICD.md` Sprint 4 4.6 and Stage 7 snippet with §15.3 #12 / §15.5 / tool table.
- [ ] 6.2 Document PII scrubbing policy (`beforeSend`, headers, cookies).
- [ ] 6.3 Document client release injection decision.
- [ ] 6.4 Document source maps decision (upload vs Non-Goal).

### 7. Verification

- [ ] 7.1 Run `openspec validate cd-observability-sentry --strict` and confirm no errors.
- [ ] 7.2 Run actionlint on `deploy.yml` — no errors.
- [ ] 7.3 Run zizmor on `deploy.yml` — no `unpinned-uses` violations (all actions SHA-40).
- [ ] 7.4 Verify `sentry-cli` dry-run (release creation) succeeds.
- [ ] 7.5 Verify deploy workflow end-to-end (staging) with Sentry DSN present and absent.
