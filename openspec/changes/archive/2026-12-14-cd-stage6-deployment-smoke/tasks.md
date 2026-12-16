# Change: cd-stage6-deployment-smoke

## Tasks

### 0. Prerequisites (artifacts & aggregator mode)

- [x] 0.1 Add `.openspec.yaml` with `skip_specs: true` (done — verify with `openspec validate --strict`).
- [x] 0.2 Register mode `stage6-testing` in `scripts/ci/stage-aggregator-verdict.mjs` (strict: no skips authorized, like `ci-complete`/`build-quality`) + extend `stage-aggregator-verdict.test.mjs`. → ya registrado (`DISABLED_JOBS`/`MODE_LABELS` + tests en línea 1041).
- [x] 0.3 Run `openspec validate cd-stage6-deployment-smoke --strict` and confirm no errors. → válido.

### 1. /ready endpoint

- [x] 1.1 Add `GET /ready` in `apps/server/src/app.ts`: raw query `SELECT COUNT(*) FROM "_prisma_migrations" WHERE "finished_at" IS NULL`; 1000 ms timeout; any error/timeout → 503; response body limited to `{ status, timestamp }` (no DB details). Table missing → 503. → handler extraído a `utils/health/ready-handler.ts` (test 200/503/body/timeout); query añade `AND "rolled_back_at" IS NULL` para que una migración revertida no bloquee readiness para siempre. → helper `apps/server/src/utils/health/migrations.ts` (`READY_TIMEOUT_MS=1000`, bigint/string→number).
- [x] 1.2 Keep `/health` as liveness + degraded (503 if DB unreachable) — do not break existing consumers. → `/health` intacto.
- [x] 1.3 Decide ECS task-def `healthCheck` stays on `/health` (liveness) — document decision (do not migrate to `/ready`). → documentado en `stage-6-deploy-staging-adjusted.md` §9b.
- [x] 1.4 Add unit tests: DB up + migrations applied → 200; DB down → 503; pending migration → 503; table missing → 503. → `migrations.unit.test.ts` (9) + `ready-handler.unit.test.ts` (4: 200, 503 pendientes, 503 error sin filtrar detalles al body, 503 timeout).

### 2. Deployment smoke script

- [x] 2.1 Create `scripts/ci/deployment-smoke.mjs` (testable module, CLI entry point) following repo pattern. → checks puros + CLI.
- [x] 2.2 Implement checks: (a) `GET /health` → 200; (b) `GET /ready` → 200; (c) digest equality via `deploy-digest-verify.mjs` (pass `EXPECTED_DIGEST` from `ecr-push` job output, fail-closed); (d) `prisma migrate status` in ECS one-off task (exit ≠ 0 → fail; reuse C3 pattern + IAM delta); (e) TLS cert validity (`openssl s_client`/`curl -checkend` on public domain, ≥ 7 days remaining, SNI verified, fail-closed on any TLS error); (f) one representative read request → 200 (endpoint: `/version` if build metadata present, else documented public read; no auth); (g) optional canary window 2-5 min, in-script env-gated (`CANARY_ENABLED=true`, default off), sample error-rate (ALB 5XX + smoke failure rate) against configurable threshold. → todo implementado; canary evalúa muestra `CANARY_REQUESTS/CANARY_ERRORS` (la recolección ALB queda al operador vía env). El one-off `migrate status` hereda `assignPublicIp` del servicio (paridad con la migración de C3), no lo fuerza a `DISABLED`.
- [x] 2.3 Create `scripts/ci/deployment-smoke.test.mjs` with unit tests for each check (mock HTTP, mock AWS, mock cert). → 16 tests.
- [x] 2.4 Ensure script outputs structured JSON report + exit code (0 = pass, 1 = fail). → `{ passed, checks, failed }`.

### 3. Wiring in deploy.yml

- [x] 3.1 Add deployment-smoke step in `deploy-staging` after existing health check (`deploy.yml:694-716`), replacing ad-hoc health-check polling only. Keep `npm run test:smoke` (Stage 7 app-level smoke) separate. → polling reemplazado por `Deployment smoke test (staging)`.
- [x] 3.2 Add deployment-smoke step in `deploy-production` only if decided (default: staging-only; document decision). → staging-only (decisión 8); producción conserva circuit breaker + `/health` + digest.
- [x] 3.3 Add comments stating this is NOT the Smoke Suite of Stage 7 (journeys). → comentario en el step y en `stage-6-deploy-staging-adjusted.md` §9b.
- [x] 3.4 Verify `STAGING_URL` is the external path (domain + TLS + WAF), not ALB DNS direct. → el script usa `BASE_URL` y exige TLS ≥ 7 días (una URL directa a ALB no tendría cert válido).
- [x] 3.5 Document IAM/secret prerequisites for ECS one-off `migrate status` (coordinate with C3). → misma red del servicio (`describe-services`) y task-def con `DATABASE_URL` ARN (patrón C3); documentado en el script y §9b.

### 4. Aggregator (blocking from day 1)

- [x] 4.1 Create `stage6-testing-complete` job: `if: always()`, `needs: [deployment-smoke]`, strict (no skips authorized), mode `stage6-testing`. → job `stage6-testing-complete` con `needs: [deploy-staging]` (el smoke vive dentro del job) y `NEEDS: toJSON(needs)`.
- [ ] 4.2 Bind `stage6-testing-complete` to ruleset 21227644 as required check (manual owner action, out-of-repo). → **BLOQUEADO (acción manual del owner)**: el job existe; el binding al ruleset es fuera del repo.
- [x] 4.3 Negative test: mismatched digest must fail the smoke (verify fail-closed behavior). → `deployment-smoke.test.mjs` "pasa si coincide y falla si difiere o falta" (`DIGEST MISMATCH`).

### 5. Documentation

- [x] 5.1 Update `docs/ci-cd/stage-6-deploy-staging-adjusted.md` with new TESTING section. → §9b.
- [x] 5.2 Document Stage 6 vs Stage 7 boundary (smoke test = infra/deploy verification; smoke suite = user journeys). → §9b.
- [x] 5.3 Verify consistency with already-updated TESTING box in `ci-cd-pipeline-empresarial.md`. → el box distingue smoke de deploy (Stage 6) y Smoke Suite (Stage 7); sin cambios adicionales.

### 6. Verification

- [x] 6.1 Run `openspec validate cd-stage6-deployment-smoke --strict` and confirm no errors. → válido.
- [x] 6.2 Run unit tests for `deployment-smoke.mjs` and confirm green. → 15 tests + `migrations.unit.test.ts` 9 tests; `tsc --noEmit` limpio.
- [ ] 6.3 Run `deploy.yml` end-to-end (staging) and confirm smoke passes. → **BLOQUEADO (externo)**: workflow `disabled_manually`, sin AWS/ECS ni `STAGING_URL`.
- [ ] 6.4 Verify TLS cert check catches an expired cert (negative test). → cubierto en unit test (`checkCertificate` con fecha pasada); sin entorno real no se probó contra un cert expirado.
