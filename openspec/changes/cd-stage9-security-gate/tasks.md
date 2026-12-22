# Tasks - cd-stage9-security-gate

## 1. Implementación

- [x] 1.1 Crear job que descarga artifacts Stage 7 SECURITY (DAST + Prowler) — job `cd-stage9-security-gate` en `deploy.yml` (DAST del run actual; Prowler del run actual o `vars.STAGE9_PROWLER_RUN_ID`).
- [x] 1.2 Emitir veredicto fail-closed por severidad threshold — `scripts/ci/stage9-security-gate.mjs` (`evaluateDastReport`, `evaluateProwlerCsv`, `evaluateSecurityGate`).
- [x] 1.3 Configurar threshold (default 0 críticos/altos) — `--max-critical` / `--max-high` + `vars.STAGE9_SECURITY_MAX_CRITICAL` / `vars.STAGE9_SECURITY_MAX_HIGH` (default 0/0).

## 2. Agregador

- [x] 2.1 Registrar en stage9-\* aggregator (a crear) — `stage9-security.needs` incluye `cd-stage9-security-gate`.

## 3. Verificación

- [x] 3.1 Ejecutar con artifacts presentes; verificar veredicto — `scripts/ci/stage9-security-gate.test.mjs` (fixtures DAST JSON + Prowler CSV, CLI PASS/FAIL); no ejecutado en Actions.
- [x] 3.2 openspec validate cd-stage9-security-gate.
- [x] 3.3 Actualizar docs/traceability/cd-stage9-security-gate.md.
