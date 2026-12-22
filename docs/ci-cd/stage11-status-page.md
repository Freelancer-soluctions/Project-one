# Stage 11 — Status Page (self-host, free)

Change `cd-stage11-status-page`. **ADVISORY**: comunicación externa, sin merge
gate. No tiene job en `deploy.yml` y queda **excluido** de los agregadores
`stage11-monitoring` y `stage11-complete`.

## 1. Decisión de tool (task 1.1; ADR-001)

Config SSOT: `config/status-page.json`.

Se elige **Uptime Kuma** (`louislam/uptime-kuma:1.23.16`, licencia MIT, puerto
3001, 90+ notifiers, health path `/`). Alternativas evaluadas:

| Tool       | Licencia   | Decisión                                             |
| ---------- | ---------- | ---------------------------------------------------- |
| OpenStatus | AGPL-3.0   | Descartado para self-host por licencia AGPL.         |
| Upptime    | MIT        | Fallback zero-hosting (GitHub Pages + Actions).      |
| Kener      | MIT        | Alternativa ligera; menos notifiers.                 |
| Gatus      | Apache-2.0 | Orientado a health checks; status page más limitada. |

La decisión cierra la pregunta abierta de `design.md`: Uptime Kuma.

## 2. Hosting self-host (task 1.2; ADR-002)

Módulo Terraform: `infrastructure/modules/status-page` (`main.tf`,
`variables.tf`, `outputs.tf`), cableado en
`infrastructure/envs/staging/main.tf`.

- **ECS Fargate** (256 CPU / 512 MiB) con task definition y servicio ECS.
- **EFS** persistente montado en `/app/data` (access point `uid/gid 1000`).
- **ALB público** (HTTP 80; HTTPS opcional con `certificate_arn` ACM).
- **WAF** opcional vía `aws_wafv2_web_acl_association` con `module.waf.web_acl_arn`.
- Logs en CloudWatch (`aws_cloudwatch_log_group`) y access logs opcionales.
- Imagen fijada por versión; `variables.tf` prohíbe `:latest`.

Variables de staging añadidas: `status_page_image` (default
`louislam/uptime-kuma:1.23.16`) y `status_page_certificate_arn` (default
`null` = solo HTTP).

## 3. Componentes y notificaciones a suscriptores (task 1.3)

Componentes configurados en `config/status-page.json`:

- `api`: HTTP `/health` (intervalo 60 s, 2 reintentos).
- `web`: HTTP `/` (frontend-dependent, intervalo 60 s, 2 reintentos).
- `database`: TCP 5432 (intervalo 60 s, 2 reintentos).

**Suscriptores**: email con doble opt-in (double opt-in) y confirmación
obligatoria; eventos `incident-open`, `incident-update`, `incident-resolve`,
`maintenance-scheduled`, `maintenance-started`, `maintenance-ended`. Canales
email (SMTP por Secrets Manager, nunca en el repo) y webhook. Sin PII.

## 4. Integración con incident response (task 1.4; ADR-003)

Depende de `cd-stage11-incident-response-alerting`. Mecanismo:
runbook + webhook. Owner: rol `communications`. Dirección:
`incident-response -> status-page`.

- Estados del anuncio: `investigating`, `identified`, `monitoring`, `resolved`.
- Componentes por severidad: SEV1 `api`/`web`/`database`; SEV2 `api`/`database`;
  SEV3 `api`; SEV4 sin componente.
- Cadencia de actualizaciones: SEV1 30 min, SEV2 60 min, SEV3 120 min, SEV4
  480 min.
- Runbook: `docs/runbooks/incidents/status-page-announcement.md`.
- Sin PII (no nombres, emails, teléfonos, direcciones ni IDs de usuario).

El script `scripts/ci/status-page.mjs` (`announce`) construye el anuncio y
rechaza PII, severidad/estado inválidos y componentes desconocidos.

## 5. Script, atestación y validación (task 2.3)

`scripts/ci/status-page.mjs`:

- `verify [--config ...] [--now ISO] [--out]`: valida config, decisión de tool
  y hosting, módulo Terraform y wiring staging, componentes, notificaciones,
  integración con incident response + runbook, atestación de ejemplo, docs,
  trazabilidad, pipeline mark y ausencia en `deploy.yml`. Salida
  `kind: stage11-status-page`, `verdict`, `checks`, `errors`. Exit 0 `PASS`,
  1 `FAIL`, 2 uso/lectura/escritura.
- `attestation --input <json> [--config ...] [--now ISO] [--out]`: valida la
  atestación de accesibilidad (HTTP/TLS, componentes visibles), entrega de
  notificaciones (email de prueba entregado con doble opt-in) y anuncio de
  incidente notificado. Frescura máxima: 30 días, no futura. Salida
  `kind: stage11-status-page-attestation-validation`.
- `announce --incident <json> [--config ...] [--now ISO] [--out]`: construye el
  anuncio de la status page sin PII. Salida
  `kind: stage11-status-page-announcement`.

Fixtures: `config/status-page.attestation.sample.json` (verificado
`2026-12-20T12:00:00Z`) y `config/status-page.incident-sample.json`
(`INC-2026-001`, SEV2, `investigating`, componente `api`).

**Estado de verificación**: se ejecutaron `verify`, `attestation` y `announce`
contra los fixtures locales. **No se ejecutaron**: despliegue real de Terraform
en staging, comprobación real de accesibilidad/TLS, envío SMTP real ni entrega
real de notificaciones/anuncios (sin credenciales AWS ni SMTP en este entorno).
La atestación real queda **pendiente** / **no se ejecutó**.

## 6. Pruebas

`scripts/ci/status-page.test.mjs`: config y decisión de tool (Uptime Kuma,
MIT, alternativas); hosting ECS Fargate + EFS; módulo Terraform y wiring
staging; componentes `api`/`web`/`database`; notificaciones email con doble
opt-in y webhook; integración con incident response y runbook; validación de
atestación (PASS, frescura/futuro, TLS, componentes, entrega); anuncio
(PASS, PII, estado/severidad/componentes, cadencia); `verify` sobre el repo
real y fallos cerrados; CLI (exit 0/1/2); doc y marca
`cd-stage11-status-page [ADVISORY] (exists)` en el pipeline.
