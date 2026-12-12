# Change: cd-observability-sentry

## Why

Stage 6 requires observability post-deploy (smoke, health, metrics, deploy markers). Today no observability exists in the codebase (change exists as proposal without implementation; zero `@sentry/*` in package.json). Without this, the rollback automático and post-deploy gate have no signal.

## What Changes

- Init Sentry in `apps/server` (SDK + DSN) and `apps/client` (SDK + DSN) with no-op degradation (init conditioned on DSN, try/catch; tests run with zero network).
- Release by deploy: `github.sha` as release tag + `environment` (staging/production) as action input; release only exists when a deploy exists.
- Deploy markers: Sentry release = marker inside Sentry charts (error↔release correlation); GitHub milestone comment = audit trail (idempotent, best-effort failure).
- Env wiring: `SENTRY_DSN` as Secrets Manager ARN in ECS task definition (both `register-task-definition` steps: add to `secrets` array + `SENTRY_RELEASE` to `environment` array); `SENTRY_AUTH_TOKEN` (least-privilege, project releases scope) in GitHub Environment.
- Client release correlation: decide and document — either inject `VITE_SENTRY_RELEASE` at build time or scope requirement to server-only.
- Source maps: decide and document — either upload to Sentry (with `sourcemaps.delete: true`) or declare as explicit Non-Goal.
- PII handling: configure `beforeSend`/headers scrubbing; document what request data is captured (method, path, status only per spec).
- Workflow steps: SHA-40 pinned (`getsentry/action-release` and `actions/github-script`), idempotent marker comment, `contents: write` trade-off documented.
- Dependencies: parent `cd-aws-deploy-pipeline` owns `deploy.yml` content (task 10.1); C1 (`cd-stage6-pipeline-activation`) is runtime prerequisite (workflow disabled, no AWS).

## Non-Goals (scope boundary)

- Full RUM / performance monitoring → future change.
- Alerting (PagerDuty/Opsgenie) → Stage 10 / observability.
- Correlation of deploys with external metrics dashboards → Sentry releases cover Sentry charts only; GitHub comment is audit-only (no `CONTEXT-CICD.md` §15.3 exists; ver `docs/ci-cd/ci-cd-pipeline-empresarial.md` §9).
- Client source map upload → decide (Non-Goal or implementation task).
- Vercel deploy (client) → out of scope.

## Impact

- Affected specs: new capabilities `sentry-error-tracking` and `sentry-deploy-markers` (ADDED requirements)
- Affected code: `apps/server/src/bin/index.ts`, `apps/client/src/main.jsx`, `.github/workflows/deploy.yml` (task-def edits + workflow steps), `docs/ci-cd/aws-deploy-architecture.md`
- Esfuerzo: **M** (medium)
- Bloqueante para: ninguno (paralelo a C1 para CI step)

## Dependencies

- Parent `cd-aws-deploy-pipeline` (owns `deploy.yml` content, task 10.1 delegates edits here).
- C1 (`cd-stage6-pipeline-activation`) — runtime prerequisite (workflow must be enabled, AWS configured).

## Risks

- Sentry DSN leak → Secret ARN pattern (never in git).
- Source maps not uploaded → unreadable stack traces (decide).
- PII sent to third party → `beforeSend` scrubbing required.
- `contents: write` escalation on deploy jobs → document trade-off.
