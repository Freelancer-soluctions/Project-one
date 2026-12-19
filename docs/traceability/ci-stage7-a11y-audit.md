# RTM — ci-stage7-a11y-audit

Change: `openspec/changes/ci-stage7-a11y-audit/`
Contrato: `docs/ci-cd/stage7-a11y-audit.md`

| Requisito                                  | Escenario                                     | Task          | Código                                                                                            | Prueba                                                                               | Evidencia                                          |
| ------------------------------------------ | --------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------- |
| Job de auditoría en Stage 7                | Existe, bloquea y es un solo job (no matriz)  | 1.1, 2.1–2.4  | `.github/workflows/deploy.yml` (`quality-a11y-audit`, needs `stage7-testing-complete`)            | `a11y-stage7-audit.test.mjs` (job, sin matrix, needs)                                | Job en Stage 7                                     |
| Piso bloqueante WCAG 2.1 AA                | WCAG 2.1 AA; violación nueva falla            | 1.2, 2.4      | `e2e/a11y/audit-plan.mjs` (`BLOCKING_TAGS`), `e2e/a11y/stage7-audit.spec.js`                      | `a11y-stage7-audit.test.mjs` + `a11y-baseline.test.mjs`                              | `a11y-summary.json` + violaciones JSON             |
| Advisory WCAG 2.2 y checklist manual       | Se reporta y no bloquea                       | 1.2, 5.3      | `e2e/a11y/audit-plan.mjs` (`ADVISORY_TAGS`, `MANUAL_CHECKLIST_2_2`)                               | `a11y-stage7-audit.test.mjs` (tags separadas, checklist advisory)                    | `advisory/*.json` + `manual-checklist-2.2-aa.json` |
| Baseline-ratchet reutilizado               | Usa `a11y-baseline.json` de Stage 4 y huellas | 1.3, 2.4      | `e2e/a11y/stage7-audit.spec.js` (`violationFingerprints`), `scripts/ci/a11y-baseline.mjs`         | `a11y-stage7-audit.test.mjs` (baseline y fingerprints)                               | Mismo baseline versionado                          |
| Sin exclusiones ni desactivación de reglas | Sin `exclude()` ni `disableRules()`           | 1.4, 5.2      | `e2e/a11y/stage7-audit.spec.js`, `e2e/a11y/audit-plan.mjs`                                        | `a11y-stage7-audit.test.mjs` (regex de ausencia)                                     | Revisión estática                                  |
| Evidencia para Acceptance record           | `testInfo.attach` + artifact                  | 1.5, 2.3, 5.4 | `e2e/a11y/stage7-audit.spec.js` (`testInfo.attach`), `deploy.yml` (upload `if: always()`)         | `a11y-stage7-audit.test.mjs`                                                         | `evidence-quality-a11y-audit-<run_id>` (30 días)   |
| Agregador estricto                         | `stage7-quality-complete` y `stage7-complete` | 3.1–3.3       | `deploy.yml` (`stage7-quality-complete`, `stage7-complete.needs`), `stage-aggregator-verdict.mjs` | `stage-aggregator-verdict.test.mjs` (`stage7-quality`), `a11y-stage7-audit.test.mjs` | Agregador estricto, sin skips                      |
| Documentación y RTM                        | Política blocking/advisory/ratchet            | 4.1, 4.2      | `docs/ci-cd/stage7-a11y-audit.md`, este RTM                                                       | Revisión                                                                             | Documentado                                        |
| Validación OpenSpec                        | `--strict`                                    | 5.1           | `openspec/changes/ci-stage7-a11y-audit/`                                                          | `openspec validate ci-stage7-a11y-audit --strict`                                    | Verde                                              |

## Notas

- No se ejecutó la auditoría contra staging real (sin `STAGING_URL` ni cuentas de los roles
  admin/user/manager). La verificación es estática: tests de scripts, `actionlint`, validación
  OpenSpec y revisión del workflow.
- `stage7-quality-complete.needs` solo incluye `quality-a11y-audit` por ahora:
  `quality-visual-regression` pertenece al change `ci-stage7-visual-regression` (aún no implementado
  en `deploy.yml`; añadirlo antes rompería el workflow). Ese change debe agregar su job a los needs.
