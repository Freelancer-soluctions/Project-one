# RTM — cd-stage6-secrets-config

Change: `openspec/changes/cd-stage6-secrets-config/`
Contrato: `docs/ci-cd/secrets-management.md`
Specs: `skip_specs: true` (rama ECS, sin cambio de comportamiento).

| Requisito                              | Escenario                                                          | Task     | Código                                                                                                                              | Prueba                                           | Evidencia                                          |
| -------------------------------------- | ------------------------------------------------------------------ | -------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | -------------------------------------------------- |
| RN-SEC-001 ARN-only injection          | Task definition referencia ARNs; `environment` solo config pública | 2.2, 6.4 | `deploy/ecs/task-definition.staging.template.json`, `scripts/ci/secrets-config-guard.mjs`                                           | `secrets-config-guard.test.mjs` (14 tests)       | Guard en job `secrets`; template sin valores       |
| RN-SEC-002 IAM de mínimo privilegio    | Execution/task role solo `GetSecretValue` sobre sus ARNs           | 2.3      | `infrastructure/modules/ecs/main.tf` (execution/task policies), `infrastructure/modules/iam-oidc/main.tf` (`PassRole` condicionado) | Revisión de módulos (`terraform validate` en C5) | Sin `Resource: "*"` en políticas de secretos       |
| RN-SEC-003 Rotación                    | Secreto rota sin redeploy; RDS master gestionado                   | 2.4      | `infrastructure/modules/rds/main.tf` (`manage_master_user_password`)                                                                | Verificación AWS pendiente (rotación Lambda)     | Doc §4; follow-up de rotación                      |
| RN-SEC-004 Auditoría                   | `GetSecretValue` visible en CloudTrail con principal y hora        | 2.5      | — (configuración de cuenta)                                                                                                         | Verificación AWS pendiente                       | Doc §5                                             |
| RN-SEC-005 Separación staging/prod     | Sin secretos ni ARNs compartidos; prefijos `STAGING_*`/`PROD_*`    | 2.6      | `docs/ci-cd/stage-6-deploy-staging-adjusted.md` §2, `deploy.yml`                                                                    | Inspección de nombres en workflow                | Paridad de prefijos por environment                |
| RN-SEC-006 Config no secreta           | Vars de repo/environment y `environment:` del template             | 3.1      | `deploy/ecs/*.template.json`, `.github/workflows/deploy.yml`                                                                        | Test de render (C6) valida placeholders          | Doc §7                                             |
| RN-SEC-007 Guard de configuración      | CI falla con valor sensible inlineado                              | 6.4      | `scripts/ci/secrets-config-guard.mjs`                                                                                               | `scripts/ci/secrets-config-guard.test.mjs`       | Step `Guard secrets config (ARN-only)` en `ci.yml` |
| RN-SEC-008 Patrón para la SDK key (C4) | SDK key como secreto, env ID público                               | 2.7      | `docs/ci-cd/secrets-management.md` §8, C4 `tasks.md` 4.1                                                                            | N/A (documento)                                  | Cross-ref C4 desbloqueado                          |

## Notas

- La rama K8s (ESO/Vault, SOPS+age) no se implementa: queda registrada en
  `proposal.md` como condicional. Si se eligiera, esta RTM se ampliaría con
  `specs/secrets-management/spec.md`.
- Las verificaciones de rotación, CloudTrail e IAM reales requieren cuenta AWS;
  se cierran junto con la activación de `deploy.yml` (C1).
