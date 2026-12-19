# Tasks

## 1. UAT automated tests

- [x] 1.1 Identify PRD requirements — mapeados IDs de reglas/RTM existentes (`RN-ORD-001/004/009`, `RN-SP-008`) + requisitos UAT de journeys (`RN-AUTH-001/002/003`, `RN-DASH-001`, `RN-USR-001`) en `e2e/uat/uat-requirements.json`.
- [x] 1.2 Tag UAT tests with requirement IDs — tags `@RN-xxx` en `e2e/tests/{login,logout,dashboard,users-crud,orders-view,sales-view}.spec.js`.
- [x] 1.3 Verify playwright test grep — `npx playwright test --grep @RN-... --list` verificado.
- [x] 1.4 Verify RTM coverage — `scripts/ci/acceptance-record.mjs` exige cada requisito con test etiquetado pasado en JUnit; probado en `acceptance-record.test.mjs`.

## 2. Acceptance record job

- [x] 2.1 Add governance-acceptance-record job — en `.github/workflows/deploy.yml` (needs `testing-e2e-regression`, `if: always()`).
- [x] 2.2 Implement Acceptance record generation — `scripts/ci/acceptance-record.mjs` (JSON + fail-closed).
- [x] 2.3 Add manual sign-off via GitHub Environment — Environment `staging-acceptance` (configurar required reviewers) + `docs/quality/uat-signoff.json` firmado.
- [x] 2.4 Upload Acceptance record as artifact — `acceptance-record-<run_id>` retención 90 días (`if: always()`).
- [x] 2.5 Verify job fails fail-closed — unit tests de sign-off ausente/checklist incompleto/test fallido/requisito sin test; job sale con exit 1.

## 3. Stage 9 integration

- [x] 3.1 Document consumption contract — `docs/quality/test-evidence-convention.md` §5.1 + `docs/quality/uat-checklist.md`.
- [x] 3.2 Configure Stage 9 to download artifact — `deploy-production` descarga `acceptance-record-<run_id>` (needs incluye `governance-acceptance-record`).
- [x] 3.3 Verify Stage 9 reads record — `deploy-production` ejecuta `acceptance-record.mjs --verify`; no re-ejecuta UAT.
- [x] 3.4 Add verification that record is complete — `verifyAcceptanceRecord` en script + step de verificación fail-closed.

## 4. Aggregator integration

- [x] 4.1 Verify stage7-complete includes stage7-acceptance-complete — `stage7-acceptance-complete.needs` incluye `governance-acceptance-record`; `stage7-complete` incluye ambos agregadores (estricto).

## 6. SoD exception logging (añadido por GOVERNANCE box Stage 7)

- [x] 6.1 Record approver name + actor from run in Acceptance record (fields: approver, approver_actor, timestamp)
- [x] 6.2 If approver = author of change: register as SoD exception (only if client/auditor requires AC-5 or equivalent)
- [x] 6.3 SoD exception includes: owner, deadline, reason (waiver register format)
- [x] 6.4 Deliver record + manifest to Stage 9 (consume: UAT gate, Compliance evidence archive, Audit trail consolidation)

## 7. Verification (SoD)

- [x] 7.1 Verify SoD exception is recorded when approver = author
- [x] 7.2 Verify SoD exception includes owner + deadline + reason
- [x] 7.3 Verify Stage 9 receives the SoD exception in the Acceptance record
