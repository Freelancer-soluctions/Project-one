# Tasks - cd-stage9-waiver-expiry

## 1. Implementación

- [x] 1.1 Añadir check de expiración en release-readiness-report.mjs (comparar deadline vs Date.now()) — `evaluateWaiverExpiry` + integración en `writeReadinessEvidence` y `verifyReadinessFile` (sobre `waiver-register.json` de `ci-stage7-release-readiness-report`).
- [x] 1.2 Waiver vencido → fail-closed — `deadline < hoy` (o deadline inválido) → `verdict: FAIL` y CLI exit 1.

## 2. Verificación

- [x] 2.1 Test con waiver vencido → fail; waiver válido → pass — `scripts/ci/release-readiness-report.test.mjs` (4 tests nuevos).
- [x] 2.2 openspec validate cd-stage9-waiver-expiry.
- [x] 2.3 Actualizar docs/traceability/cd-stage9-waiver-expiry.md.
