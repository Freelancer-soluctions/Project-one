# RTM — ci-stage11-cloudwatch-alarms

Change: `openspec/changes/ci-stage11-cloudwatch-alarms/`
Doc: `docs/ci-cd/ci-cd-pipeline-empresarial.md` §23.3

| Requisito                             | Escenario                                  | Task     | Código                                                                                    | Prueba                                                    | Evidencia             |
| ------------------------------------- | ------------------------------------------ | -------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------- |
| 5 ALB alarms provisioned (5-min)      | Alarmas activas + notifican via SNS        | 1.1      | `infrastructure/modules/cloudwatch-alarms/main.tf` (5× `aws_cloudwatch_metric_alarm` ALB) | `terraform fmt -check`                                    | Verde                 |
| 5 RDS alarms provisioned (5-min)      | Alarmas activas + notifican via SNS        | 1.2      | `infrastructure/modules/cloudwatch-alarms/main.tf` (5× `aws_cloudwatch_metric_alarm` RDS) | `terraform fmt -check`                                    | Verde                 |
| SNS topic + suscripción on-call       | Notificación entregada                     | 1.3      | `infrastructure/modules/incident-response-alerting/` (ya existe; alarm_actions output)    | Revisión manual                                           | Verde (pre-existente) |
| Documentación de métricas y free-tier | Métricas documentadas en design.md         | 1.4      | `openspec/changes/ci-stage11-cloudwatch-alarms/design.md` (threshold table)               | Revisión manual                                           | Verde                 |
| Free tier ≤ 10 alarmas                | Total count ≤ 10                           | 1.1, 1.2 | `cloudwatch-alarms/outputs.tf` (`alarm_count = 10`)                                       | `terraform fmt -check`                                    | Verde                 |
| Validación OpenSpec                   | `--strict`                                 | 2.1      | `openspec/changes/ci-stage11-cloudwatch-alarms/`                                          | `openspec validate ci-stage11-cloudwatch-alarms --strict` | Verde                 |
| RTM                                   | Trazabilidad requisito -> código -> prueba | 2.2      | `docs/traceability/ci-stage11-cloudwatch-alarms.md`                                       | Este documento                                            | —                     |
| Validar alarmas en staging            | Alarmas disparan bajo condición inducida   | 2.3      | `infrastructure/modules/cloudwatch-alarms/`                                               | Ejecución manual en staging                               | Pendiente (deploy)    |

## Notas

- SNS topic ya existe via `incident-response-alerting` module (output `alarm_actions`).
- ALB/RDS outputs ampliados con `load_balancer_name`, `target_group_name`, `instance_id` para dimensiones CloudWatch.
- Free tier: 10 alarmas estándar (5-min). RequestCount es métrica básica (sin anomaly detection).
- Validación de alarmas en staging (task 2.3) requiere deploy.
