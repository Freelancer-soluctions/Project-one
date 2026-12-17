# RTM — ci-stage7-acceptance-record

Change: `openspec/changes/ci-stage7-acceptance-record/`
Contrato: `docs/ci-cd/stage7-governance.md` §3 · `docs/quality/uat-checklist.md`

| Requisito                               | Escenario                             | Task          | Código                                                                                           | Prueba                                                                     | Evidencia                                                  |
| --------------------------------------- | ------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------------- |
| UAT automatizado con IDs                | Tests etiquetados `@RN-xxx`           | 1.1, 1.2      | `e2e/uat/uat-requirements.json`, `e2e/tests/*.spec.js` (`@RN-AUTH-001`, `@RN-ORD-009`, ...)      | `npx playwright test --grep @RN-... --list` + `acceptance-record.test.mjs` | Tags en títulos de tests                                   |
| UAT automatizado con IDs                | Cobertura RTM                         | 1.3, 1.4      | `scripts/ci/acceptance-record.mjs` (`evaluateAcceptanceRecord`)                                  | `acceptance-record.test.mjs` (`fails closed when a PRD requirement ...`)   | Manifiesto + JUnit                                         |
| Checklist manual firmado                | Existe checklist                      | 2.3           | `docs/quality/uat-signoff.json`, `docs/quality/uat-checklist.md`                                 | Plantilla sin firmar → falla                                               | Checklist 5 ítems                                          |
| Checklist manual firmado                | Sign-off con timestamp/aprobador      | 2.3           | `acceptance-record.mjs` (`manual`), `deploy.yml` Environment `staging-acceptance`                | `acceptance-record.test.mjs` (`manual signoff is missing`)                 | `manual.approvedBy/approvedAt`                             |
| Acceptance record consumido por Stage 9 | Stage 9 lee record de Stage 7         | 3.1, 3.2, 3.3 | `deploy.yml` (`deploy-production` download + verify), `test-evidence-convention.md` §5.1         | Inspección de workflow + `--verify`                                        | Artifact `acceptance-record-<run_id>` (90 días)            |
| Acceptance record consumido por Stage 9 | Sin repetir UAT                       | 3.2           | `deploy-production` no ejecuta Playwright; solo descarga/verifica                                | Inspección de workflow                                                     | Sin pasos UAT en Stage 9                                   |
| Gate fail-closed                        | Sin sign-off bloquea deploy           | 2.5, 5.2      | `acceptance-record.mjs` exit 1; `deploy-production.needs` incluye `governance-acceptance-record` | `acceptance-record.test.mjs` + `stage-aggregator-verdict.test.mjs`         | Job rojo bloquea `stage7-acceptance-complete` y producción |
| Gate fail-closed                        | Tests automatizados fallidos bloquean | 2.5, 5.2      | `acceptance-record.mjs` (`covered && passed`)                                                    | `acceptance-record.test.mjs` (`automated UAT test fails`)                  | Job rojo                                                   |
| Job acceptance record                   | `governance-acceptance-record` existe | 2.1, 2.2      | `.github/workflows/deploy.yml` (`governance-acceptance-record`)                                  | `actionlint`                                                               | Job en Stage 7                                             |
| Job acceptance record                   | Sube artifact                         | 2.4           | `deploy.yml` (`upload-artifact`, `acceptance-record-<run_id>`, 90 días, `if: always()`)          | Inspección de workflow                                                     | Registro + signoff + manifiesto                            |
| Agregador estricto                      | Falla si acceptance falla             | 4.1           | `stage7-acceptance-complete.needs: [stage7-testing-complete, governance-acceptance-record]`      | `stage-aggregator-verdict.test.mjs` (`stage7-acceptance`)                  | Agregador estricto                                         |
| Validación OpenSpec                     | `--strict`                            | 5.1           | `openspec/changes/ci-stage7-acceptance-record/`                                                  | `openspec validate ci-stage7-acceptance-record --strict`                   | Verde                                                      |

## Notas

- `deploy-production` ahora depende de `governance-acceptance-record` y verifica el
  artifact con `acceptance-record.mjs --verify`; no se pudo ejecutar el pipeline real
  (AWS/staging/Environment approval no disponibles en este entorno).
- El Environment `staging-acceptance` requiere configurar required reviewers en
  GitHub Settings → Environments para que el sign-off tenga trazabilidad nativa.
