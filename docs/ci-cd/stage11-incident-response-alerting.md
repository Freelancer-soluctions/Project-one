# Stage 11 — Incident Response + On-Call Alerting

Change `cd-stage11-incident-response-alerting`. **BLOCKING desde día 1**: sin
incident response ni on-call, una caída pasa desapercibida y se viola el SLO
de monitorización. Miembro de `stage11-monitoring` / `stage11-complete` vía
`ci-stage11-aggregator-topology` (aún pendiente); el contrato queda exportado
en `STAGE11_AGGREGATOR_REGISTRATION` y el job de `deploy.yml` usa el skip
condicional sin AWS (`vars.AWS_ROLE_ARN == ''`).

## 1. Decisión de proveedor (task 1.1)

**ADR-001**: **JSM Free** (Jira Service Management) es el proveedor por
defecto: 3 agentes, **200 SMS/mes**, 1 regla de routing por equipo y voz solo
en Standard+. **PagerDuty Free** es el fallback: 5 usuarios, **100 SMS+phone
por mes**, 1 schedule y 1 escalation policy (sin llamadas de voz en Free).
**Grafana IRM Free** (3 usuarios; push/email/Slack/Teams/Telegram) queda
**excluido** para paging por SMS porque no incluye **SMS en Colombia** en
Free. **Pregunta abierta**: confirmar JSM Free vs PagerDuty Free como
proveedor final.

## 2. Provisionamiento on-call (task 1.2)

`config/incident-response-alerting.json` define el provisionamiento esperado:

- **Schedule** `platform-oncall`: cobertura **24x7**, zona
  `America/Bogota`, rotación semanal, handoff lunes 09:00, participantes
  primary/secondary.
- **Escalation policy** `platform-escalation`: nivel 1 primary on-call
  (5 min, SMS/push/email), nivel 2 secondary on-call (10 min,
  SMS/phone/email), nivel 3 engineering manager (15 min, SMS/email).
- **Routing rule** `cloudwatch-alarms-to-oncall`: origen SNS, match
  `CloudWatch alarm state ALARM`, destino schedule `platform-oncall`,
  mapeo `CRITICAL→SEV1`, `ERROR→SEV2`, `WARNING→SEV3`, `INFO→SEV4`.

El provisionamiento real en JSM/PagerDuty es un paso manual externo: crear el
proyecto/equipo, el schedule, la escalation policy, la routing rule y el
endpoint de suscripción, y emitir una **atestación**
(`kind: stage11-oncall-provisioning-attestation`, fixture de ejemplo en
`config/incident-response-attestation.sample.json`) que se guarda en
`secrets.ONCALL_ATTESTATION_JSON`. Esa atestación tiene vigencia máxima de
**30 días** y se valida en CI (§7).

## 3. Cableado SNS desde CloudWatch (task 1.3)

**ADR-002**: SNS es el único destino de notificación de CloudWatch.

- `infrastructure/modules/incident-response-alerting/main.tf`: topic
  `aws_sns_topic.alerts` (`project-one-<environment>-alerts`), policy que solo
  permite publicar a `cloudwatch.amazonaws.com` de la cuenta propia
  (`aws:SourceAccount`) y suscripción `oncall` (email/https) que se crea cuando
  `oncall_endpoint` no está vacío.
- Outputs: `topic_arn`, `topic_name`, `alarm_actions` (lista para
  `alarm_actions` de CloudWatch) y `subscription_arn`.
- Staging (`infrastructure/envs/staging/main.tf` y `variables.tf`) instancia
  `module "incident_response_alerting"` con `incident_response_topic_name`,
  `incident_response_oncall_protocol` y `incident_response_oncall_endpoint`
  (sensible, se pasa con `TF_VAR_incident_response_oncall_endpoint`; por
  defecto vacío hasta provisionar).
- **Dependencia**: `ci-stage11-cloudwatch-alarms` aún no está implementado;
  las alarmas deben usar `alarm_actions = [module.incident_response_alerting.topic_arn]`
  (o `module.incident_response_alerting.alarm_actions`). El script falla si
  falta el topic, la policy de CloudWatch o la suscripción.

## 4. Decisión de SMS para Colombia (task 1.6)

**Decisión**: usar **JSM Free (200 SMS/mes)** como canal primario de paging en
Colombia, con **PagerDuty Free (100 SMS+phone/mes)** como fallback si se agota
la cuota o se cambia de proveedor. **Grafana IRM Free no se usa para SMS**
porque excluye Colombia en Free; quedan push/email/Slack como canales de
respaldo sin coste. Se monitorea el consumo mensual de SMS y no se usan
voz/llamadas fuera del plan Free.

## 5. Clasificación de severidad SEV1–SEV4 (task 1.4)

| Nivel | Impacto                                  | Usuarios                   | Datos                                    | SLO                                         | Respuesta | Updates | Postmortem |
| ----- | ---------------------------------------- | -------------------------- | ---------------------------------------- | ------------------------------------------- | --------- | ------- | ---------- |
| SEV1  | Caída total o pérdida de datos/seguridad | Todos o la mayoría         | Pérdida/corrupción o exposición de datos | Error budget agotado o disponibilidad < SLO | 15 min    | 30 min  | Sí         |
| SEV2  | Degradación grave sin workaround         | Grupo significativo        | Sin pérdida; riesgo de integridad        | Burn-rate alto o riesgo de agotar budget    | 60 min    | 60 min  | Sí         |
| SEV3  | Degradación menor con workaround         | Grupo pequeño o no crítica | Sin pérdida de datos                     | Burn-rate moderado                          | 240 min   | 120 min | No         |
| SEV4  | Aviso/cosmético sin impacto material     | Ninguno o caso aislado     | Sin impacto                              | Sin impacto                                 | 480 min   | 480 min | No         |

## 6. Roles de incidente (task 1.5)

- **Incident Commander (IC)**: declara severidad, coordina la respuesta, asigna
  roles, decide escalado y cierre; no ejecuta fixes salvo necesidad. Lo asigna
  el primary on-call o el engineering manager.
- **Comunicaciones**: actualiza la status page y comunica a stakeholders y
  clientes con la cadencia de la severidad; sin PII. Lo asigna el IC.
- **Operaciones**: diagnostica, ejecuta mitigación/rollback/kill-switch y
  documenta la línea de tiempo técnica. Lo asigna el IC.

## 7. Runbooks por alerta MONITORING (task 1.7)

Cada alerta tiene runbook con situación, primer paso, siguiente paso y
escalado (niveles 1–3 y criterio SEV):

- `docs/runbooks/incidents/burn-rate.md` — SLO burn-rate (SEV2 por defecto).
- `docs/runbooks/incidents/falco.md` — runtime security Falco (SEV1).
- `docs/runbooks/incidents/uptime.md` — uptime / disponibilidad (SEV1).
- `docs/runbooks/incidents/crash-loop.md` — crash-loop ECS (SEV2).

El script verifica que existan los cuatro archivos y que incluyan situación,
primer paso, escalado y un nivel SEV.

## 8. Verificación en CI (task 1.8)

**Mecanismo**: atestación de provisionamiento + health check real de SNS.

- `scripts/ci/incident-response-alerting.mjs verify --attestation <json>
[--sns-status <json>] [--now ISO] [--out]`: valida configuración, proveedor,
  Decisión SMS, provisionamiento on-call, severidades, roles, runbooks, módulo
  Terraform + staging, job de deploy y atestación (campos, vigencia ≤ 30 días,
  prueba de notificación). Si recibe `--sns-status`, exige topic existente y
  suscripción `email`/`https` confirmada (no `PendingConfirmation`). Salida
  `kind: stage11-incident-response-alerting`, `verdict` (`PASS|FAIL`), `checks`,
  `errors`, `aggregatorRegistration`. Exit 0 `PASS`, 1 `FAIL`, 2 uso/lectura.
- `deploy.yml` job `cd-stage11-incident-response-alerting`:
  `if: success() && vars.AWS_ROLE_ARN != ''`, permisos `contents: read` +
  `id-token: write`, OIDC, recoge estado real con
  `aws sns get-topic-attributes` y `aws sns list-subscriptions-by-topic`,
  exige `secrets.ONCALL_ATTESTATION_JSON` y
  `vars.INCIDENT_RESPONSE_SNS_TOPIC_ARN` (fail-closed), ejecuta `verify
--sns-status` y sube artifact
  `evidence-stage11-incident-response-alerting-<run_id>` (90 días).
- Contrato de agregador: `STAGE11_AGGREGATOR_REGISTRATION` (`mode:
stage11-monitoring`, `root: stage11-complete`,
  `job: cd-stage11-incident-response-alerting`, skip condicional
  `AWS_ROLE_ARN == ''`); `ci-stage11-aggregator-topology` debe registrarlo en
  `DISABLED_JOBS` y `STAGE11_TOPOLOGY`.

## 9. Pruebas y estado

- `scripts/ci/incident-response-alerting.test.mjs`: decisión de proveedor y
  límites Free, schedule/escalation/routing, decisión SMS Colombia,
  severidades SEV1–SEV4 y roles, runbooks, atestación y SNS status, Terraform
  - staging, job de `deploy.yml`, contrato de agregador, CLI y documentación.
- Verificación local ejecutada con el fixture de atestación y estado SNS
  simulado. **No** se creó cuenta JSM/PagerDuty, no se configuró schedule ni
  endpoint real, no se aplicó Terraform ni se entregó una notificación real en
  staging; queda pendiente provisionar y cargar los secretos/variables.
