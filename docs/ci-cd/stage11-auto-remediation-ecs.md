# Stage 11 — ECS Auto-Remediation + Assisted Actions

Change `cd-stage11-auto-remediation-ecs`. **BLOCKING con skip condicional sin
AWS** (`AWS_ROLE_ARN` vacío): la plataforma es ECS Fargate y el scheduler ya
reemplaza tasks unhealthy; este change verifica que la configuración exista y
añade alerta de crash-loop + acciones asistidas auditadas.

## 1. Reglas

- **Auto-restart = configuración de Stage 6, no lógica propia** (ADR-001):
  `healthCheck` en la task definition, health check del ALB target group,
  circuit breaker de ECS (`enable=true`, `rollback=true`) y el scheduler de
  ECS. `desiredCount >= 2`, `maximumPercent=200` y `minimumHealthyPercent=100`
  hacen que el reemplazo no pierda capacidad.
- **No hay reinicio custom** ni auto-revert propio: el rollback de release es
  de Stage 10 (digest anterior).
- **Acciones asistidas** (ADR-002): solo por `workflow_dispatch`, nunca
  automáticas. Toda acción exige `reason`, `approvedBy`, `requestedBy` y deja
  registro de auditoría (`stage11-assisted-action`) con el plan y el resultado.
- **Umbral de crash-loop**: 3 reemplazos de tasks en 5 minutos por servicio
  (default documentado; sobrescribible con `--threshold-max` /
  `--threshold-window`). La alerta apunta a incident response
  (`cd-stage11-incident-response-alerting`).

## 2. Configuración (tasks 1.1, 1.2, 1.3)

- `infrastructure/modules/ecs/main.tf`: `healthCheck` en el contenedor `api`
  (command con `/health`, `interval=30`, `timeout=5`, `retries=3`,
  `startPeriod=60`), service con `deployment_minimum_healthy_percent = 100`,
  `deployment_maximum_percent = 200` y `deployment_circuit_breaker
{ enable = true, rollback = true }`.
- `infrastructure/modules/ecs/variables.tf` y
  `infrastructure/envs/staging/variables.tf`: `desired_count` default `2`.
- `infrastructure/modules/alb/main.tf`: `health_check` del target group con
  `enabled = true`, path `/health` (default de `health_check_path`),
  `matcher = "200"`, `interval = 30`, `timeout = 5`, thresholds 2/3.
- `deploy/ecs/task-definition.staging.template.json`: `healthCheck` en el
  contenedor `api`.
- `deploy.yml` (`Update ECS service`, staging y producción):
  `--desired-count 2` y
  `--deployment-configuration "deploymentCircuitBreaker={enable=true,rollback=true},maximumPercent=200,minimumHealthyPercent=100"`.

## 3. Script

`scripts/ci/stage11-auto-remediation.mjs`:

- `verify [--ecs-tf ...] [--ecs-vars ...] [--alb-tf ...] [--alb-vars ...]
[--task-def ...] [--status <json>] [--out]`: valida healthCheck del
  contenedor (TF y template JSON), health check del ALB target group, config
  ECS (percents, circuit breaker, `desired_count` default >= 2) y, si recibe
  `--status`, el estado real de staging y producción (`desiredCount >= 2`,
  `runningCount` entre 1 y desiredCount, `deploymentController.type == 'ECS'`,
  `maximumPercent` 100–200, `minimumHealthyPercent` 0–100, circuit breaker
  enable+rollback). Salida: `kind: stage11-auto-remediation-ecs`, `verdict`
  (`PASS|FAIL`), `checks`, `errors`, `crashLoopThreshold`,
  `aggregatorRegistration`.
- `alert --events <json> [--now ISO] [--threshold-max 3] [--threshold-window 5]
[--out]`: agrupa eventos de reemplazo (`service`, `taskArn`, `stoppedAt`)
  dentro de la ventana; si un servicio alcanza el umbral emite
  `kind: stage11-crash-loop-alert` con `target: incident-response`. Exit 0
  `OK`, 1 `ALERT`, 2 uso.
- `assisted --action rollback|flag-off|force-scale --target staging|production
--reason ... --approved-by ... --requested-by ... [--run-id] [--desired-count]
[--previous-task-definition] [--flag] [--now] [--out]`: valida la petición
  (rollback exige task definition previa; force-scale exige entero 2–20;
  flag-off exige `FEATURE_<NAME>` o `all`) y escribe el registro
  `kind: stage11-assisted-action` con `audit` (`action`, `target`, `reason`,
  `approvedBy`, `requestedBy`, `runId`, `requestedAt`, `dispatchOnly: true`,
  `source: workflow_dispatch`) y `plan.steps`. Exit 0 `PASS`, 1 rechazado, 2
  uso/escritura.
- Exporta: `STAGE11_AGGREGATOR_REGISTRATION`, `CRASH_LOOP_THRESHOLD`,
  `planAssistedAction`, `evaluateCrashLoop`, `verifyAutoRemediation`,
  `validateTaskDefinitionJson`, `validateTaskDefinitionTf`, `validateAlbTf`,
  `validateEcsServiceTf`, `validateLiveStatus`.

## 4. Workflow (`deploy.yml`)

- `cd-stage11-auto-remediation-ecs`: `if: success() && vars.AWS_ROLE_ARN != ''`
  (skip condicional sin AWS infra), permisos `contents: read`,
  `id-token: write`, OIDC, recoge `describe-services` de staging y producción,
  ejecuta `verify` (fail-closed) y sube artifact
  `evidence-stage11-auto-remediation-<run_id>` (90 días).
- `stage11-assisted-action`: solo `workflow_dispatch` con `assisted_action`
  distinto de `none`. Exige `AWS_ROLE_ARN`, construye el plan auditado y
  ejecuta según la acción:
  - `rollback`: `aws ecs update-service --task-definition <previa>` + espera.
  - `force-scale`: `aws ecs update-service --desired-count N` + espera.
  - `flag-off`: registra una nueva revisión de la task definition con
    `FEATURE_FLAGS="{}"` (todos los flags OFF, fail-closed) y apunta el
    servicio a esa revisión.
  - Escribe el resultado en el registro y sube artifact
    `evidence-stage11-assisted-action-<run_id>` (90 días).
- Entradas nuevas de `workflow_dispatch`: `assisted_action`,
  `assisted_target`, `assisted_reason`, `assisted_approved_by`,
  `assisted_previous_task_definition`, `assisted_desired_count`,
  `assisted_flag`.

## 5. Agregador (tasks 1.6, 1.7)

- El change `ci-stage11-aggregator-topology` **aún no ha aterrizado**. Cuando
  lo haga, debe registrar `cd-stage11-auto-remediation-ecs` en
  `stage11-monitoring` (sub) y `stage11-complete` (raíz), y autorizar su skip
  condicional (`AWS_ROLE_ARN == ''`) en `DISABLED_JOBS` y en el mapa de
  topología `STAGE11_TOPOLOGY`. El contrato queda exportado en
  `STAGE11_AGGREGATOR_REGISTRATION` y fijado por test.
- **Semántica dispatch-only vs skip del agregador**: las acciones asistidas
  solo existen en ejecuciones `workflow_dispatch`; el job
  `stage11-assisted-action` queda fuera del mapa de topología (no es member
  del agregador). El skip condicional del job `cd-stage11-auto-remediation-ecs`
  solo es válido cuando `vars.AWS_ROLE_ARN == ''`; con AWS configurado, el job
  corre y un skip/failure tiñe el agregador. La alerta de crash-loop es una
  regla operativa (no un job de push).

## 6. Activación y staging (task 2.3)

- Validación local con los archivos reales de IaC + estado simulado de
  staging/producción y fixtures de eventos/acciones. **No** se ejecutó contra
  AWS real ni se disparó la acción asistida en staging (pendiente en este
  entorno).
- La alerta de crash-loop se conecta al destino de incident response cuando
  aterrice `cd-stage11-incident-response-alerting` (SNS/alarm rule).

## 7. Pruebas

`scripts/ci/stage11-auto-remediation.test.mjs`: template JSON y TF de
healthCheck; health check del ALB (bloque ausente, disabled, matcher, path,
variable); config ECS (circuit breaker, percents, desired default); estado
live staging/producción (desired/running/controller/percents/breaker); verify
PASS y fail-closed; crash-loop (umbral 3/5, fuera de ventana, por servicio,
futuros, umbral custom, input inválido); acciones asistidas (planes rollback,
flag-off y force-scale; rechazos por acción/target/motivo/aprobador/requestedBy/
desired/flag); registro del agregador; wiring de inputs, jobs, OIDC,
artifacts y comandos `--desired-count 2` / `maximumPercent=200` /
`minimumHealthyPercent=100`; CLI de `verify`, `alert` y `assisted`; marca
`(exists)` en `§23.3`.
