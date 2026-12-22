# CI/CD Pending Validation Registry

Generated: 2026-12-17
Scope: active OpenSpec changes related to CI/CD (heuristic: `ci-*`, `cd-*`, and named CI/CD keywords)
Source: `openspec/changes/<name>/tasks.md` (read-only; no tasks.md was modified)

## Summary

- Total CI/CD changes reviewed: 41
- Changes with pending validation tasks: 36 (5 skipped: `ci-gaps-priority-1-2`, `ci-stage7-e2e-regression`, `ci-stage7-ci-budget-guard`, `ci-stage7-synthetic-monitoring`, `ci-stage7-test-data-isolation` — all tasks `[x]`)
- Total pending tasks: 488
- Pending tasks by category (primary category per task): PR-run: 29, merge-run: 63, manual: 105, local: 291

Category key:

- **PR-run** — validate in a `pull_request` job run
- **merge-run** — validate after merge / on push to main (push event, post-merge jobs, scheduled workflows on main, attest, deploy, release)
- **manual** — action outside CI (AWS/GitHub config, ruleset bindings, user pushes/merges/dispatches, account provisioning)
- **local** — validate locally (tests, lint, build, docs, `openspec validate`)

---

## Change: ci-eslint-v10-upgrade

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] "Verificar que el advisory pasa" (Fase 1) — **PR-run** (advisory job `eslint-v10-advisory` runs on PRs; currently BLOCKED upstream: `eslint-plugin-react@7.37.5` crashes under ESLint 10)
- [ ] "npm run lint pasa con ESLint 10 en client/server/e2e" (Validación) — **PR-run** (same blocker; partial: server/e2e pass, client exit 2)
- [ ] Fase 2 promotion items (7 tasks: bump `eslint`/`@eslint/js` to 10.x, `typescript-eslint`, lockfile, `eslint-suppressions.json`, CODEOWNERS check, `quality-policy.md` date, retire advisory job) — **local** (implementation; re-validated in a PR when the advisory turns green and promotion unblocks)
      **Notes:** Fase 2 is explicitly BLOQUEADA until upstream plugins publish ESLint-10-compatible releases.

## Change: cd-stage11-synthetic-activation

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 1.1 Crear/editar archivos según design; 1.2 Añadir guardas/validaciones — **local** (implementation)
- [ ] 2.1 Ejecutar tests; 2.2 openspec validate — **local**
      **Notes:** Generic template tasks; activation itself (uncomment cron + `SYNTHETIC_MONITORING_ENABLED`) is documented in `ci-stage7-synthetic-monitoring`.

## Change: sync-specs-post-retirement

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 1.1 Locate drift (grep `git-manager|spec-manager` in specs) — **local**
- [ ] 2.1–2.5 Re-point 5 spec files — **local**
- [ ] 3.1–3.3 Verification greps + structure/intent review — **local**
- [ ] 3.4 Run prompt-hygiene/contract test suites (`npx vitest run`, expected 44/44) — **local**
      **Notes:** All spec-text work; no CI-run validation required.

## Change: cd-stage11-dora-export

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 1.1 Crear/editar archivos según design; 1.2 Añadir guardas/validaciones — **local**
- [ ] 2.1 Ejecutar tests; 2.2 openspec validate — **local**

## Change: ci-e2e-ephemeral-critical

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 3.1 Verificar que el subset corre en < 5 min (pendiente de run verde con `prisma: 'true'`) — **PR-run** (job lives in Stage 4 POST-BUILD of `ci.yml`; needs a green run)
      **Notes:** Everything else (0.x, 1.x, 2.x, 3.2, 3.3, 4.1) is `[x]`.

## Change: cd-aws-deploy-pipeline

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 1.6 [~] docker-build verde sin credenciales AWS en PR activa; 4.2 [~] flujo fase 1 (docker-build verde + jobs cloud skipped con razón) — **PR-run** (4.2 also achievable via `workflow_dispatch`)
- [ ] 2.6 [~] jobs cloud reportan skipped con razón cuando falta `AWS_ROLE_ARN` — **merge-run** (push event)
- [ ] 4.4 `openspec validate "cd-aws-deploy-pipeline"`; 9.4 `openspec validate --strict` final — **local**
- [ ] 5.1–5.4 Fase 2 ECR (Floci practice, repo ECR + lifecycle policy, OIDC role + trust policy, `AWS_ROLE_ARN` repo variable) — **manual** (AWS/GitHub provisioning)
- [ ] 5.5 Verificar post-merge: `docker-build` verde + `ecr-push` sube tag SHA a ECR — **merge-run**
- [ ] 6.1–6.4 Fase 2 ECS (Floci practice, VPC/ALB/SG, cluster+task def, environment `staging` secrets incl. `STAGING_*`/`AES_GCM_KEY` ARNs) — **manual**
- [ ] 6.5 Deploy real a staging + smoke post-deploy verdes (`BASE_URL` remoto) — **merge-run**
- [ ] 7.1–7.2, 7.4 Fase 2 RDS (practice, provision RDS, wire `loadSecrets()` real consumer) — **manual**
- [ ] 7.3 Migrar staging a RDS (`DATABASE_URL` real + migrate como paso del deploy) — **merge-run** (deploy pipeline; substrate AWS pendiente)
- [ ] 8.1–8.3 Fase 2 producción (OIDC practice, cluster prod + RDS prod + environment con reviewers, dominios/TLS) — **manual**
- [ ] 8.4 Activar `deploy-production`: approval + health check 5 min verdes — **merge-run**
- [ ] 9.1 Simular deploy fallido → circuit breaker revierte — **merge-run**
- [ ] 9.2 Redeploy manual del tag anterior desde ECR (< 15 min) — **merge-run**
- [ ] 9.3 Probar `prisma migrate down` en staging y documentar rollback de BD — **manual**
- [ ] 10.1 Aplicar cambio hermano `cd-observability-sentry` tras Phase 2 verde — **manual**
      **Notes:** Hard merge-order dependency on archived `ci-preview-environments` (already satisfied per 0.1–0.3).

## Change: ci-build-runtime-verification

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 1.1 Trivy blocking scan pasa en PR activa (#231) — **PR-run**
- [ ] 1.2 Evidencia post-merge: `cosign verify-attestation --type vuln` encuentra la atestación — **merge-run**
- [ ] 1.3 Malware scan steps pasan post-merge — **merge-run**
- [ ] 2.1 Vincular `Build Security Complete` como required check en ruleset 21227644 — **manual** (owner confirmation + ruleset PUT)
- [ ] 2.2 Verificar que un `Build Security Complete` rojo bloquea el merge en PR activa — **PR-run** (requires 2.1 first)
- [ ] 3.2 attest job se salta en PR y permisos del build job correctos — **PR-run**
- [ ] 3.4 Confirmar permisos del build job en la GitHub Actions UI — **manual**
- [ ] 4.2 harden-runner reporta egress en audit mode (PR: job `image`; post-merge: job `attest`) — **PR-run** (secondary: merge-run for `attest`)
- [ ] 4.3 Ejecutar 4.1/4.2 en runs reales de la PR y post-merge — **PR-run** (secondary: merge-run for `attest`/`transfer-gate`)
- [ ] 5.1 Job de Dependabot / validación de config pasa en PR — **PR-run**
- [ ] 5.2 Config de Dependabot válida y aceptada en PR — **PR-run**
- [ ] 5.3 Gates DCO + Verify Commit Signatures pasan para PRs de Dependabot — **PR-run**
- [ ] 6.2 Verificar post-merge el runbook end-to-end de transfer-package y registrar evidencia — **merge-run**
- [ ] 6.3 Revisar job `image-boot-smoke` reconstruido vs diseño original — **local** (code review)
- [ ] 6.4 Runtime no simulable en local: igualdad de config digests, `.digest` en `imagetools inspect`, binding tar→registry — **merge-run**
- [ ] 7.1 harden-runner egress en PR; graduación a `block` post-merge (2–4 semanas de datos) — **PR-run** (graduation is a post-merge process decision)
- [ ] 7.2 Firewall nativo de GitHub documentado en §30.4 — **local**
- [ ] 8.1 `openspec validate ci-build-runtime-verification`; 8.2 verificar que los changes originales se pueden archivar — **local**

## Change: single-main-agent

**Status:** proposal ✓, design ✓, tasks ✓ (no specs dir)
**Pending tasks needing validation:**

- [ ] 6.1 Verificar bug #26758 con una delegación real a reviewer/researcher; 7.3/7.4 Ejecutar tareas reviewer/researcher con read/glob/grep sin GUARDRAIL_BLOCKED — **manual** (agent-behavior verification via live delegations)
- [ ] 6.2–6.6, 7.1–7.2, 7.5, 8.1–8.6, 9.1–9.7, 10.1–10.4, 11.1, 11.2, 11.4, 11.5 — **local** (config edits, guardrails rule/test updates, docs, JSONC validity, guardrails tests, token-cost measurement)
- [ ] 11.3 Full eval (all tasks pass, no regressions); 11.6 Confirm no regression en el ciclo SDD completo — **manual**
      **Notes:** Not pipeline-CI related; included per heuristic. Validation is agent/config-level.

## Change: ci-build-docker-cache-and-vuln-fix

**Status:** proposal ✓, design ✓, tasks ✓ (no specs dir)
**Pending tasks needing validation:**

- [ ] 4.1 Push a main y verificar que el scan bloqueante (CRITICAL+HIGH) pase — **merge-run**
- [ ] 4.2 Verificar que los steps de cosign attest (#3) y ClamAV (#5) se ejecuten — **merge-run** (push-event steps)

## Change: silent-exit-detection-refinement

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 2.1 Verificar con una delegación real que las salidas sin envelope ya no disparan retry; 2.2 Verificar que `<task_result>` vacío SÍ sigue disparando retry — **manual** (live agent delegation)
- [ ] 4.1 Commit con el mensaje indicado — **manual** (commit action)
- [ ] 5.1–5.3 Investigar Fix B/C/D — **manual** (marked FUTURE/REVIEW, out of implementation scope)
- [ ] 3.1 Actualizar `docs/opencode/output-contracts.md` — **local**

## Change: cd-stage9-evidence-archive

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 1.1 Crear/editar archivos según design; 1.2 Añadir guardas/validaciones — **local**
- [ ] 2.1 Ejecutar tests; 2.2 openspec validate — **local**

## Change: cd-stage9-approval-workflow-dispatch

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 1.1 Crear/editar archivos según design; 1.2 Añadir guardas/validaciones — **local**
- [ ] 2.1 Ejecutar tests; 2.2 openspec validate — **local**

## Change: cd-stage6-runtime-activation

**Status:** proposal ✓, design ✓, tasks ✓ (no specs dir)
**Pending tasks needing validation:**

- [ ] §1 AWS provisioning (14 tasks): [C1 1.2/1.3 vars+secrets], [C1 3.3/3.4 IAM trust/role separation], [C1 5.1/5.2 circuit breaker], [C5 1.4/3.1/3.4/5.3 terraform init/plan/apply], [C10 1.6/3.1/3.2/6.3 seed+lock-wait+volume-verify] — **manual** (AWS/GitHub provisioning or external DB)
- [ ] §1 deploy.yml E2E + scheduled (11 tasks): [C3 6.1 migrate log], [C3 6.2 negative: failed migration aborts deploy], [C2 5.1 E2E green], [C2 5.2 digest en task ECS], [C9 6.3 smoke pasa], [S1 5.3 IaC plan scan gate], [S2 3.3 scheduled workflow runs en main], [S2 9.3 scheduled captura drift], [C1 8.2 E2E post-merge green], [C1 8.3 `queue: max` con 2 pushes], [C1 8.4 circuit breaker rollback] — **merge-run**
- [ ] §2 GitHub environments & ruleset (8 tasks): habilitar `deploy.yml`, environments `staging`/`production`, branch protection, bind `stage6-testing-complete`/`stage6-security-complete`/`stage6-*` a ruleset 21227644 — **manual**
- [ ] §3 Sentry (4 tasks): [C7 1.2 prerequisite], [C7 4.3 `SENTRY_AUTH_TOKEN`], [C7 7.4 sentry-cli dry-run] — **manual**; [C7 7.5 deploy workflow E2E con/sin DSN] — **merge-run**
- [ ] §4 Feature flags (10 tasks): [C4 2.1 spec], [C4 3.1 SDK], [C4 4.1/4.3 secret+env config], [C4 5.1/5.2 provider project+flags], [C4 8.1/8.2 flags OFF en staging] — **manual**; [C4 6.3 both paths pass in CI], [C4 8.3 both-path CI passes] — **PR-run** (matrix workflow runs on PR)
- [ ] §5 Manifest render K8s N/A (6 tasks: C6 2.2/2.3/3.2/4.2/4.3/5.2) — **manual** (disposition/recording; N/A — ECS elegido); [C6 5.3 negative attestation (requiere imagen real)], [C6 6.3 end-to-end deploy green (bloqueada)] — **merge-run**
- [ ] §6 Secrets config K8s N/A (7 tasks: C8 1.2/4.1/4.2/4.3/4.4/4.5/5.2) — **manual** (N/A disposition)
- [ ] §8 Masked data (8 tasks): [C11 3.1 PII inventory (PIA)], [C11 3.3 OWASP/PIA sign-off] — **manual** (blocked); [C11 1.3/2.1/2.2/3.2/4.1-4.9/7.1] — **manual** (N/A — sintético elegido, disposition)
- [ ] §9 [C5 7.1] Create `specs/infrastructure-as-code/spec.md` (DEFERRED) — **local**
- [ ] §10 [G1 3.3] + [G1 5.1] ruleset-binding follow-up (manual owner) — **manual**; [G1 5.3] `deploy.yml` E2E staging: attestation verify gate pasa — **merge-run**
- [ ] §10b [G3-T9] Deployment object aparece tras un test deploy (advisory) — **merge-run**
- [ ] §10c Pact gates (14 tasks): [G2-T1/T2 precondition Go-No-Go], [G2-T3 secrets PACT_*] — **manual**; [G2-T4..T11 implement steps/jobs/secrets/docs], [G2-T12 openspec validate] — **local**; [G2-T13 dry-run antes de bloquear], [G2-T14 can-i-deploy bloquea en contrato incompatible] — **merge-run**
      **Notes:** Largest pending registry: consolidation of runtime/external tasks from 16 Stage 6 changes; most blocked on AWS, GitHub environments, or external accounts.

## Change: cd-stage9-waiver-expiry

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 1.1 Crear/editar archivos según design; 1.2 Añadir guardas/validaciones — **local**
- [ ] 2.1 Ejecutar tests; 2.2 openspec validate — **local**

## Change: cd-stage9-security-gate

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 1.1 Crear/editar archivos según design; 1.2 Añadir guardas/validaciones — **local**
- [ ] 2.1 Ejecutar tests; 2.2 openspec validate — **local**

## Change: ci-stage7-dast-active-scan

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 1.5 Verificar `zap-af.yaml` con ejecución real Docker/ZAP contra staging (bloqueado: sin `STAGING_URL`/`DAST_USER_*`) — **merge-run** (job `security-dast-active-scan` lives in `deploy.yml`, push event)
- [ ] 5.3 Verificar que el Monitor Job Test termina el scan en degradación (corrida real ZAP contra staging) — **merge-run**

## Change: ci-aggregator-skip-authorization

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 8.3 Push y verificar en CI — **PR-run** (push to PR branch; also observable on push-to-main)
- [ ] 8.4 Confirmar que `CI Complete` pasa — **PR-run** (required aggregator)
- [ ] 8.5 Confirmar que solo `ESLint 10 Advisory` falla (advisory, non-blocking) — **PR-run**

## Change: merge-planner-into-reviewer

**Status:** proposal ✓, design ✓, tasks ✓ (no specs dir)
**Pending tasks needing validation:**

- [ ] 1.1 review skills exist + discoverable; 2.1–2.5 reviewer.md skill-loading/compact-output/`write: allow`; 3.1–3.4 orchestrator/AGENTS routing; 4.1–4.3 config remove planner; 5.1–5.3 retire planner files — **local** (prompt/config/docs edits + greps + JSONC parse)
- [ ] 6.1–6.3 Run eval baseline + score recall + set cheapest passing `reviewer.model` — **manual** (eval runs)
- [ ] 7.1 Run review-spec/review-code eval ≥90% recall — **manual**
- [ ] 7.4 Run CI (coverage, lint, format) y verificar gates verdes — **PR-run**
- [ ] 7.2 Sample review output sin findings de coverage/lint/format; 7.3 inviolable-rules tests; 7.5 lint de archivos cambiados — **local**

## Change: ci-stage7-cloud-posture-prowler

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 1.1 Provision IAM role ProwlerScan; 1.2 Revisar `prowler-additions-policy.json`; 1.3 Verificar asunción de rol — **manual** (AWS access required; blocked)
- [ ] 2.5 Verificar job runs y produce reporte (preflight omite advisory sin `vars.PROWLER_ROLE_ARN`) — **merge-run** (scheduled workflow on main)
- [ ] 3.4 Definir promoción advisory→blocking (owner + deadline 2027-01-15) en docs — **manual**

## Change: learning-cicd-profesional

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] §1 README nivel (1.1); §2 guía 25 (2.1–2.10); §3 guía 26 (3.1–3.7); §4 guía 27 (4.1–4.8); §5 guía 28 (5.1–5.9); §6 guía 29 (6.1–6.7) — **local** (authoring docs)
- [ ] §8 cross-references (8.1–8.4); §9 anti-duplicación (9.1–9.4); §10 markdown QC (10.1–10.4); §11 README wrap-up (11.1) — **local** (link/content checks)
- [ ] §12.2–12.5, 12.7 reconciliación con repo real (refs/URLs/conteos) — **local**
- [ ] 12.6 Verificar en CI el gate de prosa `npm run docs:vale` sobre guía 23 y README (no ejecutable en local: vale no instalado) y registrar evidencia — **PR-run**
      **Notes:** §7 (guide 23) fully `[x]`.

## Change: ci-stage7-aws-approval-guard

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 1.1 Crear/editar archivos según design; 1.2 Añadir guardas/validaciones — **local**
- [ ] 2.1 Ejecutar tests; 2.2 openspec validate — **local**

## Change: frontend-tbt-optimization

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] §1 Lighthouse CI medición (1.1–1.4); §2 Sentry tree-shaking (2.1–2.4); §3 Sentry deferred init (3.1–3.4); §4 socket.io out of entry (4.1–4.2); §5 vendor chunks (5.1–5.3); §6 size-limit ratchet (6.1–6.4) — **local** (implementation + `ANALYZE=true npm run build`, `npm run size`, tests)
- [ ] 7.1 Lighthouse local ×3 TBT ≤ 300ms; 7.2 ANALYZE build; 7.3 `npm run test` client; 7.4 `openspec validate` — **local**
- [ ] 7.5 Push y verificar en CI que el TBT baja de 966ms a ≤ 400ms (ratchet hacia 300ms) — **PR-run**

## Change: ci-stage7-api-security-testing

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 3.4 Verificar jobs fail-closed en fallo de autorización o rate-limit (corrida real contra staging pendiente: sin `STAGING_URL` ni secretos) — **merge-run** (Stage 7 jobs in `deploy.yml`)

## Change: ci-stage7-acceptance-record

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] §6 SoD logging (6.1–6.4: approver fields, SoD exception, waiver format, deliver record+manifest to Stage 9) — **merge-run** (fields materialize in the `governance-acceptance-record` job of `deploy.yml`)
- [ ] §7 Verification SoD (7.1 approver=author registrado; 7.2 owner+deadline+reason; 7.3 Stage 9 recibe la excepción) — **merge-run**

## Change: ci-stage7-a11y-audit

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] §1 scripts (1.1–1.5), §2 workflow (2.1–2.3), §3 aggregators (3.1–3.4), §4 docs (4.1–4.2), 5.2–5.3 static verification — **local** (implementation + static checks)
- [ ] 2.4 Verificar que el job falla fail-closed en violaciones nuevas — **merge-run** (job in `deploy.yml` Stage 7)
- [ ] 5.4 Verificar evidencia adjunta para Acceptance record — **merge-run** (artifact produced in `deploy.yml` run)
      **Notes:** Only 5.1 (openspec validate) is already `[x]`.

## Change: ci-testcontainers

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] §1 setup (1.1–1.5), §2 smoke tests AWS (2.1–2.3), §3 verificación local (3.1–3.3), §5 docs (5.1–5.2), §6 vs packaged (6.1–6.3) — **local** (Docker local: `npm run test:integration`, `docker ps`, doc/spec checks)
- [ ] 4.1 Verificar job `test-integration` de `ci.yml` corre los tests AWS y `timeout-minutes: 10` alcanza — **PR-run**
- [ ] 4.2 Verificar compatibilidad config CI Vitest (`maxWorkers: 1, isolate: false, retry: 2`) con Testcontainers — **PR-run**

## Change: ci-stage7-visual-regression

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] §1 scripts (1.1–1.4), §2 workflow (2.1–2.3), §3 aggregator (3.1), §4 docs (4.1–4.3), §5 verification (5.1–5.4) — **local** (implementation + static verification)
- [ ] 2.4 Verificar job corre y produce diff report — **merge-run** (job in `deploy.yml` Stage 7, advisory)

## Change: ci-stage5-runtime-verification

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 1.1 Verificar gate `publish` corre en PRs a main — **PR-run**
- [ ] 1.2 Positive: gate pasa → publish → digest verificado → agregadores verdes — **merge-run**
- [ ] 2.1–2.2 Retirar changesets / config changesets (limpieza pendiente a propósito); 2.3 Dry-run semantic-release detecta commits convencionales — **local**
- [ ] 2.4 Positive: gate pasa → version → tag + alias en registry — **merge-run**
- [ ] 3.1 Candidate tag con digest correcto — **merge-run**
- [ ] 4.1–4.4 Releases de prueba: tag bloqueado, `git push --force` falla, attestation Sigstore auto-genera, resurrection protection — **merge-run**
- [ ] 5.1–5.6 Archivar los 6 changes originales — **manual** (openspec archive actions)

## Change: ci-stage7-smoke-journeys

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 1.4 Smoke suite completa en < 5 min (BLOQUEADO: requiere staging desplegado) — **merge-run** (job `testing-smoke-journeys` in `deploy.yml`)
- [ ] 3.3 Smoke suite acotada (duración real requiere staging) — **merge-run**

## Change: ci-stage4-sonar-quality-gate

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 5.3 PR activa con token antes del flip a bloqueante — **PR-run**
- [ ] 5.4 Verificar combinación de lcov (unit + integration) con c8 en una muestra (`coverage-merged-*`) — **PR-run** (artifacts produced in PR runs)
- [ ] 5.5 Provisionar `SONAR_TOKEN`/`SONAR_HOST_URL` — **manual** (secrets prerequisite)
- [ ] 5.6 Criterio de graduación: ≥1 ciclo completo en verde/amber sin COE antes de `SONAR_QUALITY_GATE_WAIT=true` — **merge-run** (full cycle observed on main; flip is manual)

## Change: ci-stage7-release-readiness-report

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] §1 job (1.1–1.7), §2 evidence manifest (2.1–2.5), §3 waiver register (3.1–3.4), §4 acceptance-record consumption (4.1–4.5) — **local** (implementation + static verification)
- [ ] 5.1 `openspec validate` — **local**
- [ ] 5.2–5.8 Report FAIL when any gate fails; readiness.json content; SHA-256 re-hash; retention 90d; links en summary; waiver owner/deadline/reason; SoD consumed — **merge-run** (observed in `deploy.yml` Stage 7/9 runs)
- [ ] 6.1–6.2 Documentar consumo del security gate / registrar Non-goals — **local**
- [ ] 6.3 Verificar que un fallo DAST/BOLA en Stage 7 impide el deploy a producción — **merge-run**

## Change: ci-stage7-rate-limit-burst-shape

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 1.1 Crear/editar archivos según design; 1.2 Añadir guardas/validaciones — **local**
- [ ] 2.1 Ejecutar tests; 2.2 openspec validate — **local**

## Change: ci-stage11-digest-rescan-daily

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 1.1 Crear/editar archivos según design; 1.2 Añadir guardas/validaciones — **local**
- [ ] 2.1 Ejecutar tests; 2.2 openspec validate — **local**

## Change: ci-schemathesis-blackbox

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 3.3 Verificar que el resumen de cobertura se publica en el PR — **PR-run** (job has `pull-requests: write`; Stage 4 POST-BUILD in `ci.yml`)
- [ ] 3.4 Verificar run verde con datos sembrados (0 warnings) y evidencia en el JUnit — **PR-run**

## Change: ci-scheduled-trivy

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] §1 workflow edits (1.1–1.5), §2 docs (2.1), 3.1–3.3 local dry-runs (Trivy Docker, npm audit, actionlint), 3.5 no-duplication check, 3.6 spec annotation sync — **local**
- [ ] 3.4 Trigger `workflow_dispatch` en `scheduled-security.yml` y verificar artifact `trivy-sarif`, alerts en Security tab (category `trivy`), logs de `npm-audit` sin fallar el run — **manual** (user-triggered dispatch; not a PR or push event)

## Change: ci-budget-cross-stage

**Status:** proposal ✓, specs ✓, design ✓, tasks ✓
**Pending tasks needing validation:**

- [ ] 1.1 Crear/editar archivos según design; 1.2 Añadir guardas/validaciones — **local**
- [ ] 2.1 Ejecutar tests; 2.2 openspec validate — **local**

---

## Change-by-change tally (pending tasks → PR / merge / manual / local)

| Change                               | Pending | PR     | merge  | manual  | local   |
| ------------------------------------ | ------- | ------ | ------ | ------- | ------- |
| ci-eslint-v10-upgrade                | 9       | 2      | 0      | 0       | 7       |
| cd-stage11-synthetic-activation      | 4       | 0      | 0      | 0       | 4       |
| sync-specs-post-retirement           | 10      | 0      | 0      | 0       | 10      |
| cd-stage11-dora-export               | 4       | 0      | 0      | 0       | 4       |
| ci-e2e-ephemeral-critical            | 1       | 1      | 0      | 0       | 0       |
| cd-aws-deploy-pipeline               | 27      | 2      | 7      | 16      | 2       |
| ci-build-runtime-verification        | 19      | 9      | 4      | 3       | 3       |
| single-main-agent                    | 34      | 0      | 0      | 5       | 29      |
| ci-build-docker-cache-and-vuln-fix   | 2       | 0      | 2      | 0       | 0       |
| silent-exit-detection-refinement     | 7       | 0      | 0      | 6       | 1       |
| cd-stage9-evidence-archive           | 4       | 0      | 0      | 0       | 4       |
| cd-stage9-approval-workflow-dispatch | 4       | 0      | 0      | 0       | 4       |
| cd-stage6-runtime-activation         | 89      | 2      | 18     | 59      | 10      |
| cd-stage9-waiver-expiry              | 4       | 0      | 0      | 0       | 4       |
| cd-stage9-security-gate              | 4       | 0      | 0      | 0       | 4       |
| ci-stage7-dast-active-scan           | 2       | 0      | 2      | 0       | 0       |
| ci-aggregator-skip-authorization     | 3       | 3      | 0      | 0       | 0       |
| merge-planner-into-reviewer          | 24      | 1      | 0      | 4       | 19      |
| ci-stage7-cloud-posture-prowler      | 5       | 0      | 1      | 4       | 0       |
| learning-cicd-profesional            | 61      | 1      | 0      | 0       | 60      |
| ci-stage7-aws-approval-guard         | 4       | 0      | 0      | 0       | 4       |
| frontend-tbt-optimization            | 26      | 1      | 0      | 0       | 25      |
| ci-stage7-api-security-testing       | 1       | 0      | 1      | 0       | 0       |
| ci-stage7-acceptance-record          | 7       | 0      | 7      | 0       | 0       |
| ci-stage7-a11y-audit                 | 18      | 0      | 2      | 0       | 16      |
| ci-testcontainers                    | 18      | 2      | 0      | 0       | 16      |
| ci-stage7-visual-regression          | 16      | 0      | 1      | 0       | 15      |
| ci-stage5-runtime-verification       | 17      | 1      | 7      | 6       | 3       |
| ci-stage7-smoke-journeys             | 2       | 0      | 2      | 0       | 0       |
| ci-stage4-sonar-quality-gate         | 4       | 2      | 1      | 1       | 0       |
| ci-stage7-release-readiness-report   | 32      | 0      | 8      | 0       | 24      |
| ci-stage7-rate-limit-burst-shape     | 4       | 0      | 0      | 0       | 4       |
| ci-stage11-digest-rescan-daily       | 4       | 0      | 0      | 0       | 4       |
| ci-schemathesis-blackbox             | 2       | 2      | 0      | 0       | 0       |
| ci-scheduled-trivy                   | 12      | 0      | 0      | 1       | 11      |
| ci-budget-cross-stage                | 4       | 0      | 0      | 0       | 4       |
| **TOTAL**                            | **488** | **29** | **63** | **105** | **291** |

Notes on counting:

- Each pending task is assigned exactly one primary category (totals reconcile: 29 + 63 + 105 + 291 = 488). Tasks whose text spans two run contexts (e.g., `ci-build-runtime-verification` 4.2/4.3: PR for `image`, post-merge for `attest`) are counted under the PR-run primary and the secondary context is noted inline.
- "N/A"-marked but unchecked tasks in `cd-stage6-runtime-activation` (K8s/masking branches) are counted as **manual** (disposition/recording actions remain open).
- Changes skipped (all tasks `[x]`): `ci-gaps-priority-1-2`, `ci-stage7-e2e-regression`, `ci-stage7-ci-budget-guard`, `ci-stage7-synthetic-monitoring`, `ci-stage7-test-data-isolation`.
- Non-CI/CD active changes excluded by heuristic: `add-event-reminders`, `add-event-rsvp`, `add-patch-endpoints`, `add-sse-notification-infrastructure`, `adjust-global-rate-limit`, `frontend-data-architecture`, `mcp-proxy-semantic-activation`, `pbt-candidate-locations`, `server-fix-role-permits-authorization`, `2026-04-19-document-system-modules`, `add-ical-export`.
