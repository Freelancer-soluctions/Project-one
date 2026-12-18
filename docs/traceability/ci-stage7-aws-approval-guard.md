# RTM — ci-stage7-aws-approval-guard

Change: `openspec/changes/ci-stage7-aws-approval-guard/`
Contrato: `docs/ci-cd/ci-cd-pipeline-empresarial.md` §66.2/§67.1/§67.3 · `docs/ci-cd/stage7-security.md` §1

| Requisito                                  | Escenario                                  | Task     | Código                                                                                   | Prueba                                                         | Evidencia                              |
| ------------------------------------------ | ------------------------------------------ | -------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------- |
| Precondición AWS para DAST activo y ráfaga | Var vacía → skip fail-closed, stage teñido | 1.1, 2.1 | `.github/workflows/deploy.yml` (`if: vars.AWS_PENTEST_APPROVAL_REF != ''` en ambos jobs) | `aws-approval-guard.test.mjs` (guard + `stage7-security` skip) | Skip de ambos jobs; agregador rojo     |
| Precondición AWS para DAST activo y ráfaga | Var definida → jobs ejecutan               | 2.2      | `.github/workflows/deploy.yml` (sin otra condición de skip en ambos jobs)                | `aws-approval-guard.test.mjs` (guards exactos)                 | Jobs corren normalmente                |
| Precondición documentada en la caja        | §67.1 con bloque y §66.2 con regla         | 1.2      | `docs/ci-cd/ci-cd-pipeline-empresarial.md` (§66.2, §67.1, fila §67.3 con fuente AWS)     | `aws-approval-guard.test.mjs` (docs)                           | Revisión documental                    |
| Variable requerida documentada             | `vars.AWS_PENTEST_APPROVAL_REF` listada    | 1.3      | `docs/ci-cd/stage7-security.md` §1 (tabla de variables requeridas)                       | `aws-approval-guard.test.mjs` (docs)                           | Tabla de variables de Stage 7 SECURITY |
| Validación OpenSpec                        | `--strict`                                 | 2.3      | `openspec/changes/ci-stage7-aws-approval-guard/`                                         | `openspec validate ci-stage7-aws-approval-guard --strict`      | Verde                                  |

## Notas

- Con `vars.AWS_PENTEST_APPROVAL_REF` vacía, `security-dast-active-scan` y
  `security-api-rate-limit-burst` se saltan; `security-api-authz-ab` (needs DAST)
  también se salta. `stage7-security-complete` es estricto (ningún skip autorizado),
  así que queda rojo (fail-closed) hasta registrar la aprobación de AWS.
- La variable guarda la referencia (p. ej. ID de caso AWS Support o del formulario
  Simulated Events). EKS no figura en los servicios permitidos sin aprobación y el
  request flooding de login/API está prohibido por AWS.
