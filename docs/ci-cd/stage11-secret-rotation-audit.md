# Stage 11 — Secret Rotation Audit

Change `cd-stage11-secret-rotation-audit`. **BLOCKING** (higiene de secretos),
gobierno. No tiene merge gate: corre en un **workflow separado**
(`.github/workflows/secret-rotation-audit.yml`) y queda **excluido** de
`stage11-monitoring` / `stage11-complete`; el veredicto se aplica con la
checklist de release-readiness y el gate manual.

## 1. Decisiones (ADR)

- **ADR-001:** ECS inyecta secretos al arranque de la task con AWS Secrets
  Manager / SSM Parameter Store (`valueFrom` ARN en la task definition). No se
  usa Vault ni External Secrets Operator: son específicos de Kubernetes.
- **ADR-002:** La auditoría exige `task.startedAt > secret.lastRotatedAt`: toda
  task en ejecución debe cumplir `startedAt > lastRotatedAt`: las tasks
  verificadas deben estar **iniciadas después** de la última rotación.
- **ADR-003:** Fuente de la fecha de última rotación: metadata de Secrets
  Manager (`LastRotatedDate`, si la rotación automática está activa), si no SSM
  (`Parameter.LastModifiedDate`), y como fallback la fecha manual del
  inventario (`lastRotatedAt`).
- **Force-new-deployment:** en staging es automático cuando hay tasks
  obsoletas; en production requiere aprobación (`approve_force_production`) y
  emite alerta antes de forzar.

## 2. Inventario (task 1.1)

`config/secret-rotation.inventory.json` es la fuente de verdad:

- **Clases:** `database` (DB, max age 90 días), `thirdPartyTokens`
  (third-party tokens, 90 días) y `deployCredentials` (credenciales de
  despliegue OIDC, 180 días).
- **Secretos:** cada entrada tiene `id`, `name`, `environment`, `class`,
  `provider`, `secretId`, `autoRotation`, `maxAgeDays`, `lastRotatedAt`,
  `lastRotationSource` y `expiryAlert` (`enabled`, `windowDaysBefore`,
  `channel`).
- **Expiry alert:** alerta `MONITORING` de severidad `SEV2` (config
  `expiryAlert`); la auditoría emite `stage11-secret-rotation-alert` cuando
  `daysUntilExpiry <= windowDaysBefore` y falla si el secreto ya venció.
- **OIDC:** las credenciales de despliegue (`AWS_ROLE_ARN`,
  `STAGE10_PLAN_ROLE_ARN`, `STAGE10_APPLY_ROLE_ARN`) son roles OIDC, sin
  claves estáticas de larga duración.

## 3. Workflow separado (tasks 1.2, 1.3, 1.4)

`.github/workflows/secret-rotation-audit.yml` (job `secret-rotation-audit`):

- Gateado por `vars.SECRET_ROTATION_AUDIT_ENABLED == 'true'`; requiere
  `vars.AWS_ROLE_ARN`, `vars.SECRET_ROTATION_ECS_CLUSTER` y
  `vars.SECRET_ROTATION_ECS_SERVICE` (fail-closed). Opcional
  `vars.SECRET_ROTATION_ENVIRONMENT` (default `staging`).
- Corre diario (06:00 UTC) y por `workflow_dispatch` con `environment` y
  `approve_force_production`.
- Usa OIDC (`aws-actions/configure-aws-credentials` con `role-to-assume` e
  `id-token: write`), recoge servicio/tasks ECS y metadata de rotación de
  Secrets Manager/SSM, y ejecuta
  `node scripts/ci/secret-rotation-audit.mjs audit`.
- Si el reporte pide `forceNewDeployment`, ejecuta
  `aws ecs update-service --force-new-deployment` (task 1.3). En staging es
  automático; en production solo con `--approve-force-production`; si no,
  emite alerta de aprobación.
- Verifica que CI no use credenciales de larga duración (task 1.4): escanea
  `.github/workflows`, exige `role-to-assume` en `configure-aws-credentials`,
  rechaza `aws-access-key-id`/`aws-secret-access-key` y referencias
  `secrets.AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`; confirma el proveedor
  OIDC en `infrastructure/modules/iam-oidc` (Stage 6). Los literales `test` de
  stacks emulados están permitidos.
- Evidencia: artifact `evidence-secret-rotation-audit-<run_id>` con
  `if: always()` y retención de 90 días.

## 4. Script

`scripts/ci/secret-rotation-audit.mjs`:

- `verify [--inventory path] [--now ISO] [--out path]`: valida inventario
  (clases, max age, last rotation, expiry alert, ADR-001/002/003), workflow
  separado, ausencia de job en `deploy.yml`, credenciales CI/OIDC, fixture de
  staging, documentación, trazabilidad y marca del pipeline. Salida
  `stage11-secret-rotation-audit-verify` con `checks`.
- `audit --input <json> [--inventory path] [--environment staging|production]
[--approve-force-production] [--now ISO] [--out path]`: evalúa edad de cada
  secreto, alerts de expiración, tasks ECS (`startedAt > última rotación`),
  decisión de force-new-deployment y credenciales CI. Salida
  `stage11-secret-rotation-audit` con `verdict` (`PASS|FAIL`), `secrets`,
  `expiryAlerts`, `alerts`, `tasks`, `forceNewDeployment`,
  `requiresApproval`, `ciCredentials` y `errors`.
- Exit: 0 `PASS`; 1 `FAIL`; 2 uso, lectura o escritura.

## 5. Validación en staging (task 2.3)

`config/secret-rotation.sample-staging-input.json` representa un snapshot de
staging (servicio, dos tasks iniciadas el 2026-12-11 y metadata de rotación de
`staging/DATABASE_URL` del 2026-12-10). La validación local ejecuta:

```bash
node scripts/ci/secret-rotation-audit.mjs audit \
  --input config/secret-rotation.sample-staging-input.json \
  --inventory config/secret-rotation.inventory.json \
  --now 2026-12-21T12:00:00Z \
  --out stage11-reports/secret-rotation-audit-report.json
```

Resultado local: **PASS**. No se ejecutó el job contra AWS/staging en vivo (no
hay credenciales ni cluster desde este entorno): la validación real en staging
queda **pendiente / unverified** hasta configurar las variables y correr el
workflow.

## 6. Pruebas

`scripts/ci/secret-rotation-audit.test.mjs`: inventario y clases; validación
de campos; fuente de fecha ADR-003; audit staging PASS con fixture; estado
sin fugas entre auditorías; tasks obsoletas + force automático en staging;
límite estricto `startedAt`; tasks vacías/fecha inválida; aprobación en
production; alertas de expiración y expirado; auditoría CI/OIDC (repo limpio,
secreto de larga duración, clave estática, falta de `role-to-assume`, literal
`test`); workflow separado y exclusión de `deploy.yml`; verify PASS/FAIL;
marca del pipeline y alineación; CLI verify/audit y códigos de salida.

## 7. Verificación

```bash
node scripts/ci/secret-rotation-audit.mjs verify \
  --inventory config/secret-rotation.inventory.json \
  --out stage11-reports/secret-rotation-audit-verify.json
npx vitest run --config config/vitest/vitest.scripts.config.js \
  scripts/ci/secret-rotation-audit.test.mjs
```

Pendiente de AWS/staging (no verificable aquí): crear los secretos/roles y
variables en el entorno, activar `SECRET_ROTATION_AUDIT_ENABLED`, ejecutar el
workflow, confirmar el force-new-deployment con tasks obsoletas y la entrega
real de alertas de expiración.
