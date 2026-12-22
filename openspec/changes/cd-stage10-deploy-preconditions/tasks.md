# Tasks - cd-stage10-deploy-preconditions

- [x] 1.1 Crear scripts/ci/deploy-preconditions.mjs (digest-eq, attestation-verify, record-vigente, oidc-probe, concurrency-check).
- [x] 1.2 Añadir job cd-stage10-deploy-preconditions en deploy.yml (Stage 10) con needs:[cd-stage9-acceptance-verification], if: success() (fail-closed, NO if:always).
- [x] 1.3 Reconciliar con checks existentes de deploy-production (acceptance record, release readiness, digest pin) — sin duplicar.
- [x] 1.4 Documentar el job de prueba OIDC (captura sub real) y el rol plan/apply en docs/ci-cd/secrets-management.md.
- [x] 2.1 Unit tests: digest diff -> fail; attestation fail -> fail; record vencido -> fail; concurrencia -> encolado.
- [x] 2.2 Smoke test con record valido -> PASS.
- [x] 3.1 actionlint sobre deploy.yml.
- [x] 3.2 openspec validate cd-stage10-deploy-preconditions --strict.
- [x] 4.1 Actualizar docs/traceability/cd-stage10-deploy-preconditions.md.
