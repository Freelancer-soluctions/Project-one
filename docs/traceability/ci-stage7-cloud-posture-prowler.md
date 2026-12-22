# RTM — ci-stage7-cloud-posture-prowler

Change: `openspec/changes/ci-stage7-cloud-posture-prowler/`
Contrato: `docs/ci-cd/stage7-security.md` §4

| Requisito                       | Escenario                                   | Task         | Código                                                                                                          | Prueba                                                                  | Evidencia                                                |
| ------------------------------- | ------------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------- |
| Prowler cloud posture job       | Existe y corre en cron + cambio IaC         | 2.1          | `.github/workflows/scheduled-security.yml` (`security-cloud-posture-prowler`, push `infrastructure/**`)         | `scripts/ci/cloud-posture-workflow.test.mjs`                            | Job en scheduled-security.yml                            |
| Advisory (no bloqueante)        | Exit code 3 no bloquea                      | 2.3, 4.4     | `prowler aws -z ...`                                                                                            | `cloud-posture-workflow.test.mjs` (`-z` presente)                       | `-z/--ignore-exit-code-3`                                |
| Credenciales read-only por OIDC | Rol ProwlerScan + External ID               | 1.1–1.3, 4.2 | `scheduled-security.yml` (`role-to-assume`, `role-external-id`, `id-token: write`), docs §4                     | `cloud-posture-workflow.test.mjs` (role-external-id) + revisión de docs | `vars.PROWLER_ROLE_ARN` / `vars.PROWLER_EXTERNAL_ID`     |
| Alcance solo cuenta AWS         | No K8s CIS; `--services` limita scope       | 2.2, 4.2     | `scheduled-security.yml` (`--services s3 iam ec2 rds cloudtrail cloudwatch logs kms vpc eks`)                   | `cloud-posture-workflow.test.mjs`                                       | Postura cuenta AWS; kube-bench sigue en Stage 6          |
| Reporte como artifact           | CSV/HTML para Stage 9                       | 2.4, 4.3     | `scheduled-security.yml` (`-M csv html -o reports/prowler`, upload-artifact)                                    | `cloud-posture-workflow.test.mjs`                                       | `evidence-security-cloud-posture-prowler-<run_id>` (90d) |
| Fuera del agregador             | No es miembro de `stage7-security-complete` | 3.1          | `deploy.yml` (`stage7-security-complete.needs` sin prowler)                                                     | `cloud-posture-workflow.test.mjs`                                       | Workflow separado                                        |
| Documentación IAM/escalación    | Rol, OIDC, External ID, advisory → blocking | 3.1–3.3      | `docs/ci-cd/stage7-security.md` §4                                                                              | Revisión de documento                                                   | Documentado                                              |
| Promoción advisory → blocking   | Owner + deadline + forma blocking           | 3.4          | `docs/ci-cd/stage7-security.md` §4 (owner security lead, deadline 2027-01-15, `-z` fuera → job programado rojo) | `cloud-posture-workflow.test.mjs` (docs)                                | Promoción definida                                       |
| Validación OpenSpec             | `--strict`                                  | 4.1          | `openspec/changes/ci-stage7-cloud-posture-prowler/`                                                             | `openspec validate ci-stage7-cloud-posture-prowler --strict`            | Verde                                                    |

## Notas

- Provisionar el rol IAM `ProwlerScan` (SecurityAudit +
  job-function/ViewOnlyAccess + `prowler-additions-policy.json`) con OIDC y
  External ID es trabajo externo de AWS: no se ejecutó en este entorno. Hasta
  entonces el preflight del job emite notice y no bloquea (advisory).
- No se ejecutó Prowler contra una cuenta AWS real; sin `PROWLER_ROLE_ARN` el job
  no produce reporte. La verificación es estática (workflow + tests + actionlint).
