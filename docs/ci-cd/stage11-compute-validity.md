# Stage 11 — Compute Validity

Change `cd-stage11-compute-validity`. **BLOCKING condicional**: la plataforma
actual es **ECS Fargate** (sin EKS ni managed node groups), así que el chequeo
de node/AMI aplica la regla **N/A explícita** y el veredicto operativo es
**conditional-ADVISORY** (ver proposal: "si no hay nodos EKS, reclasificar como
conditional-ADVISORY con regla N/A explícita"). El resto de chequeos (tasks
standalone, reemplazo de tasks de servicio, alerta de task retirement) sí se
evalúan y puede fallar.

Se ejecuta en su propio workflow (`compute-validity.yml`, fuera del agregador
`stage11-monitoring` / `stage11-complete`). El veredicto BLOCKING se aplica por
la checklist de release-readiness y el gate manual (ver design).

## 1. Spike: ECS Fargate vs EKS/managed nodes (task 1.1)

- **Decisión**: la infraestructura del proyecto es ECS Fargate
  (`infrastructure/modules/ecs`, sin recursos EKS ni managed node groups; sin
  EC2 Auto Scaling). Plataforma declarada: `ecs-fargate`.
- **Node/AMI**: en Fargate no existen nodos que rotar, por lo que el chequeo
  `evaluateNodes({ platform: 'ecs-fargate' })` devuelve `status: 'N/A'`,
  `advisory: true` y la regla explícita
  `"ECS Fargate has no EKS Auto Mode or managed node groups: node/AMI age check is N/A (conditional-ADVISORY)"`.
- **EKS / managed node groups**: implementados en el script para adopción futura
  (`platform: 'eks-auto'` o `'managed'`):
  - EKS Auto Mode (ADR-001): edad de nodo ≤ 21 días (reducible, reemplazo
    automático). Nodo con edad > 21 días → violación `node-age-exceeded`.
  - Managed node groups (ADR-002): el AMI parcheado lo despliegas tú; cada nodo
    debe usar `latestPatchedAmiId`. AMI distinto → violación `ami-not-patched`.
- Si se declara `platform: 'ecs-fargate'` con nodos EKS/managed, el script falla
  (no se ignora silenciosamente).

## 2. Script

`scripts/ci/compute-validity.mjs`:

- `check --input <json> [--now ISO] [--out stage11-reports/compute-validity-report.json] [--max-standalone-hours 24] [--max-old-drain-minutes 60]`
  - Entrada: `environment`, `platform` (`ecs-fargate|eks-auto|managed`),
    `nodes` (`{id, runtime, createdAt, amiId}`), `latestPatchedAmiId`,
    `services` (`{name, status, desiredCount, runningCount, taskDefinition}`),
    `tasks` (`{taskArn, group, taskDefinitionArn, startedAt}`),
    `healthEvents` (formato AWS Health: `eventTypeCode`, `service`,
    `startTime`, `endTime`, `eventArn`, `eventDescription`; timestamps ISO o
    epoch), `healthEventsAvailable`, `healthEventsError`.
  - Salida: `kind: stage11-compute-validity`, `generatedAt`, `environment`,
    `platform`, `conditional` (`ADVISORY (N/A: ECS Fargate, no EKS/managed nodes)`
    o `BLOCKING`), `verdict` (`PASS|FAIL`), `checks` (`nodes`, `retirement`,
    `tasks`), `alerts`, `violations`, `errors`, `gaps`, `limits`,
    `spikeDecision`.
  - Exit: 0 `PASS`; 1 `FAIL`; 2 uso, lectura o escritura.
- Funciones exportadas: `evaluateNodes`, `evaluateRetirementEvents`,
  `isRetirementEvent`, `evaluateTasks`, `checkComputeValidity`; constantes
  `REPORT_KIND`, `ALERT_KIND`, `EKS_AUTO_MAX_NODE_AGE_DAYS`,
  `DEFAULT_MAX_STANDALONE_TASK_HOURS`, `DEFAULT_MAX_OLD_TASK_DRAIN_MINUTES`,
  `RETIREMENT_WINDOW_HOURS`, `PLATFORMS`.

## 3. Task retirement events (AWS Health) (task 1.3)

- `isRetirementEvent`: `eventTypeCode` con `TASK_RETIREMENT`, `TASK_RETIRE` o
  `RETIREMENT` (ej. `AWS_ECS_TASK_RETIREMENT_SCHEDULED`), servicio ECS/FARGATE
  (o ausente).
- `evaluateRetirementEvents`: alerta si el evento termina dentro de la ventana
  de 24 h (`endTime >= now - 24h`), incluye eventos próximos (fin futuro).
  Emite `kind: stage11-compute-validity-alert`, `target: incident-response`,
  `severity: high`, evento, inicio/fin y motivo (verificar reemplazo de tasks
  del servicio). Estado `ALERT`; un `ALERT` hace `verdict: FAIL`.
- **Gap**: la API AWS Health (`health:DescribeEvents`) requiere plan de soporte
  Business o Enterprise; en Free/Basic puede fallar. El workflow lo captura:
  `healthEventsAvailable: false` → chequeo `N/A` explícito con gap
  `health-api-unavailable` y warning; el resto de chequeos sigue. La alerta se
  conecta a incident response cuando aterrice
  `cd-stage11-incident-response-alerting`.

## 4. Standalone lifetime y reemplazo de tasks de servicio (task 1.4)

- **Tasks standalone**: `group` que no empieza por `service:` (p. ej.
  `family` o grupo custom). Si la edad supera `maxStandaloneTaskHours` (default
  **24 h**) → violación `standalone-lifetime-exceeded`.
- **Tasks de servicio** (`group: "service:<name>"`):
  - servicio inexistente o no `ACTIVE` → violación `orphan-service-task`;
  - task con `taskDefinitionArn` distinto del `taskDefinition` actual del
    servicio y edad > `maxOldTaskDrainMinutes` (default **60 min**) → violación
    `stale-service-task` (el reemplazo no drenó a tiempo);
  - task con la task definition actual → OK.
- Fechas inválidas, futuras, `taskArn`/`group` ausentes → errores (FAIL).

## 5. Workflow

`.github/workflows/compute-validity.yml` (`schedule` diario `0 5 * * *` +
`workflow_dispatch`):

- Job `compute-validity`, gate `vars.COMPUTE_VALIDITY_ENABLED == 'true'`,
  `permissions: contents: read, id-token: write`.
- Falla en cerrado si faltan `vars.AWS_ROLE_ARN` o
  `vars.COMPUTE_VALIDITY_ECS_CLUSTER`; opcionales:
  `vars.COMPUTE_VALIDITY_PLATFORM` (default `ecs-fargate`) y
  `vars.COMPUTE_VALIDITY_ENVIRONMENT` (default `staging`).
- OIDC → recoge `list-services`/`describe-services`,
  `list-tasks`/`describe-tasks` (running) y `aws health describe-events`
  (`services=ECS,eventTypeCategories=scheduledChange`), arma
  `stage11-reports/compute-input.json` con `jq` y ejecuta
  `compute-validity.mjs check`. Si Health falla, marca `healthEventsAvailable:
false` y continúa con warning.
- Evidencia: artifact `evidence-compute-validity-<run_id>` (`if: always()`,
  90 días).

## 6. Alcance, agregador y staging (tasks 2.2, 2.3)

- **Excluido** de `stage11-monitoring` / `stage11-complete` (design): no hay
  job en `deploy.yml`; BLOCKING vía checklist de release-readiness + gate
  manual.
- Validación local con fixtures (ECS Fargate PASS con node N/A; standalone
  vencido; task de servicio sin reemplazar; retiro con alerta; Health API no
  disponible como gap; EKS Auto >21 días; managed sin AMI parcheada). **No** se
  ejecutó el workflow contra AWS ni se validó un clúster real de staging
  (pendiente configurar variables y credenciales en este entorno).

## 7. Pruebas

`scripts/ci/compute-validity.test.mjs`: nodos N/A en Fargate y rechazo de
nodos EKS en Fargate; EKS Auto ≤21 días / >21 / entradas inválidas; managed
con AMI parcheada / sin parchear / `latestPatchedAmiId` y `amiId` obligatorios;
plataforma/now/nodes inválidos; clasificación de eventos de retiro y alertas
(ventana, epoch, próximos, ordenados, antiguos/ajenos/asociados a EC2,
malformados); tasks standalone 24 h exacto/vencido/umbral custom; task de
servicio vieja >60 min / reciente / task def actual / drenaje custom; huérfanas
por servicio inexistente o inactivo; entradas inválidas y límites; check PASS
Fargate con advisory, FAIL por standalone, FAIL con alerta de retiro, gap de
Health API, EKS/managed; CLI PASS/FAIL/errores/umbrales; wiring del workflow;
doc, marca `(exists)` en `§23.3` y ausencia de `compute-validity` en
`deploy.yml`.
