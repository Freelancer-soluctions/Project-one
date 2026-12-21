# Stage 11 — Observability Stack (Prometheus + OTel + Grafana)

Change `cd-stage11-observability-stack`. **BLOCKING desde día 1**: sin la ventana
de retención de 30 días, las métricas del SLO no se pueden resolver. Config
SSOT: `config/observability-stack.json`.

## 1. Decisión de hosting (ADR-002, ADR-004)

- **Decisión registrada: self-host.** Prometheus + Grafana + OpenTelemetry
  Collector corren en ECS Fargate con EFS para el TSDB de Prometheus; fallback
  EC2 si se requiere mayor IOPS. Retención de 30d a coste cero de licencia.
- **Grafana Cloud Free** queda solo como fallback si la ventana SLO se acorta a
  `<= 14d`: ofrece 10 000 series, 50 GB de logs/traces y 14d de retención, y su
  restricción `14d < 30d SLO window` impide usarlo con la ventana actual de 30
  días (28-30d).
- **Grafana Cloud Pro** ($19/mes) queda diferido pendiente de presupuesto
  (`deferred-pending-budget`). Pregunta abierta: confirmar presupuesto; hasta
  entonces rige el self-host.

## 2. Retención Prometheus (task 1.1)

Flags configurados en el módulo Terraform
`infrastructure/modules/observability` y aplicados en el servicio ECS:

- `--storage.tsdb.retention.time=30d` (`prometheus_retention_time`, default
  `30d`, validación `>= 30d`).
- `--storage.tsdb.retention.size` = 80% del disco TSDB
  (`prometheus_retention_size_percent`, default `80`, validación `80-85`), como
  **safety net** de disco. `tsdb_size_gb` default `20 GB`; el tamaño efectivo se
  calcula en el local `prometheus_retention_size_bytes`.

**Fórmula de sizing**:

```text
seconds × samples/s × 1-2 bytes/sample
```

Ejemplo: `30 días = 2 592 000 s`; con `1 000 samples/s` y `2 bytes/sample` el
TSDB requiere `~5.18 GB` (`2592000 × 1000 × 2 = 5 184 000 000 bytes`). Ajustar
`tsdb_size_gb` y el porcentaje (80-85%) con la carga real.

`enable_retention_flags=false` (variable de staging
`observability_enable_retention_flags`) retira ambos flags para rollback.

## 3. Stack y provisioning (task 1.2)

- `infrastructure/modules/observability/{main.tf,variables.tf,outputs.tf}`:
  EFS + access point, security groups, IAM execution role, log groups
  CloudWatch y servicios ECS `prometheus`, `grafana` y `otel_collector`, con
  imágenes pinneadas.
- Wiring en `infrastructure/envs/staging/main.tf` (`module "observability"`) y
  variables en `infrastructure/envs/staging/variables.tf`:
  `observability_prometheus_retention_time=30d`,
  `observability_prometheus_retention_size_percent=80`,
  `observability_tsdb_size_gb=20`, `observability_enable_retention_flags=true`.
- Configs en `deploy/observability/`:
  - `prometheus.yml`: scrape de `api:3000` en `/metrics`, `rule_files` con
    `alert-rules.yml`.
  - `otel-collector.yml`: receptor OTLP (`4317` gRPC / `4318` HTTP) y exporter
    `prometheus` en `8889`.
  - `grafana-dashboard.json` (uid `stage11-observability`): 4 paneles — HTTP p95
    latency (ms), HTTP error rate, HTTP request rate, WebSocket connections.
  - `alert-rules.yml`: `Stage8HighLatencyP95` (`> 500`) y
    `Stage8HighErrorRate` (`> 0.05`).

> Provisioning real en AWS y render de Grafana **no** se ejecutaron en este
> entorno (sin credenciales Terraform/AWS); sí se verifica el cableado estático.

## 4. Instrumentación OpenTelemetry (tasks 1.3, 1.4; ADR-003)

Diseño fail-closed sin dependencias nuevas (OTLP/HTTP JSON):

- **Server** (`apps/server/src/config/telemetry.ts`): si
  `OTEL_EXPORTER_OTLP_ENDPOINT` no está definido, `initTelemetryFromEnv()`
  deja el cliente deshabilitado y no hace red. Con endpoint válido exporta
  `/v1/traces`, `/v1/metrics` y `/v1/logs`; un fallo/timeout loguea warning y la
  app continúa. `apps/server/src/bin/index.ts` inicializa al arrancar y
  `apps/server/src/app.ts` monta `telemetry.middleware` (método, path sin query,
  status y duración; sin PII). Las métricas Prometheus
  (`http_request_duration_ms`, `http_requests_total`) se exponen en `/metrics`
  vía `apps/server/src/socket/monitor/metrics.ts`. Variables:
  `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_NAME`,
  `OTEL_TRACES_SAMPLER_ARG` (sampling default `0.1`).
- **Client** (`apps/client/src/config/telemetry.js`): con
  `VITE_OTEL_EXPORTER_OTLP_ENDPOINT` ausente es no-op; si está presente exporta
  `/v1/metrics` y `/v1/traces` con `sendBeacon` (fallback `fetch`), sin cookies
  ni query strings. `apps/client/src/main.jsx` lo inicializa diferido a idle y
  registra la carga de página. Variables: `VITE_OTEL_EXPORTER_OTLP_ENDPOINT`,
  `VITE_OTEL_SERVICE_NAME`, `VITE_OTEL_TRACES_SAMPLER_ARG`.

## 5. Alertas del baseline Stage 8 (task 1.6)

Los umbrales salen de `e2e/performance/baseline.json` (`p95Ms: 500`,
`errorRate: 0.05`) y están cableados en `deploy/observability/alert-rules.yml`
y `deploy/observability/grafana-dashboard.json`. `scripts/ci/observability-stack.mjs
verify` compara baseline, config, reglas y dashboard (falla si divergen).

## 6. Rollback (task 2.4)

**Revertir los flags de retención en staging**:

1. Aplicar en staging `observability_enable_retention_flags=false` (retira
   `--storage.tsdb.retention.time` y `--storage.tsdb.retention.size` y vuelve a
   los defaults de Prometheus).
2. Esperar a que el servicio Prometheus esté estable y verificar
   `/api/v1/status/flags`.
3. Confirmar que las métricas del SLO se resuelven; reactivar `30d`/`80%` cuando
   exista capacidad.

`scripts/ci/observability-stack.mjs rollback` emite el plan JSON con
`action: revert-retention-flags`, la variable a poner en `false` y los flags
retirados. Requiere redeploy del servicio Prometheus (no hay cambio de código).

## 7. Verificación (tasks 2.1, 2.2)

- `node scripts/ci/observability-stack.mjs verify --config config/observability-stack.json --out stage11-reports/observability-stack-report.json`:
  valida config, hosting, sizing, Terraform, dashboards, alertas, instrumentación,
  rollback, docs, pipeline y job; exit `0` PASS / `1` FAIL / `2` uso.
- `sizing --seconds N --samples-per-second N [--bytes-per-sample 1|2]`:
  calcula bytes/GiB con la fórmula.
- `rollback`: genera el plan de rollback.
- Job `cd-stage11-observability-stack` en `.github/workflows/deploy.yml`
  (`if: success()`), sube `evidence-stage11-observability-stack-<run_id>`
  (90 días). Se registra en el agregador vía
  `ci-stage11-aggregator-topology` (contrato
  `aggregatorRegistration: stage11-monitoring / stage11-complete`).
- Pruebas: `scripts/ci/observability-stack.test.mjs`,
  `apps/server/src/config/telemetry.unit.test.ts`,
  `apps/client/src/config/telemetry.unit.test.js`.

## 8. Límites

- No se aplicó Terraform ni se verificaron flags/dashboards en un Prometheus o
  Grafana reales en este entorno.
- El colector OTLP/HTTP JSON asume el receptor estándar del OTel Collector;
  `/metrics` sigue siendo la fuente Prometheus para las alertas.
- Grafana Cloud Free retiene 14d (< 30d): solo viable si se acorta la ventana
  SLO; Grafana Cloud Pro queda pendiente de presupuesto.
