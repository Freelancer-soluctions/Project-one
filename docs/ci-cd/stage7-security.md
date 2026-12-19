# Stage 7 — Seguridad sobre staging: DAST, API Security y Cloud Posture

Cubre los changes `ci-stage7-dast-active-scan`, `ci-stage7-api-security-testing` y
`ci-stage7-cloud-posture-prowler`. Los jobs de DAST/API Security viven en
`.github/workflows/deploy.yml` (Stage 7, bloqueantes) y Prowler en
`.github/workflows/scheduled-security.yml` (advisory, workflow separado).

## 1. Orden y agregadores

- **TESTING primero, DAST después**: `security-dast-active-scan` tiene
  `needs: [stage7-testing-complete]` para no mutar datos durante E2E/UAT.
- **DAST → BOLA/BFLA → rate-limit**:
  `security-api-authz-ab` necesita `security-dast-active-scan`;
  `security-api-rate-limit-burst` necesita `security-api-authz-ab` (último del stage).
- `stage7-security-complete` es un agregador **estricto** (ningún skip autorizado)
  con `needs: [security-dast-active-scan, security-api-authz-ab, security-api-rate-limit-burst]`.
  Modo `stage7-security` registrado en `scripts/ci/stage-aggregator-verdict.mjs`.
- `stage7-complete` incluye `stage7-testing-complete`, `stage7-acceptance-complete`
  y `stage7-security-complete`.
- **Precondición AWS (bloqueante externo)**: `security-dast-active-scan` y
  `security-api-rate-limit-burst` tienen `if: vars.AWS_PENTEST_APPROVAL_REF != ''`.
  Si la variable está vacía, ambos jobs se saltan y `stage7-security-complete`
  (estricto, sin skips autorizados) queda rojo. La variable guarda la referencia
  de la confirmación escrita de AWS Support o del formulario Simulated Events
  (presentado con ≥2 semanas de antelación); EKS no figura en la lista de
  servicios permitidos sin aprobación y el request flooding de login/API está
  prohibido por AWS. Ver `docs/ci-cd/ci-cd-pipeline-empresarial.md` §66.2 y §67.1.
- **Prowler queda fuera de `stage7-security-complete`**: corre en cron/cambios IaC
  en `scheduled-security.yml` y es advisory; su reporte lo consume Stage 9 directamente.

### Variables requeridas (Stage 7 SECURITY)

| Variable / secreto                        | Uso                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------- |
| `vars.AWS_PENTEST_APPROVAL_REF`           | Precondición AWS de DAST activo y ráfaga (vacía → skip fail-closed) |
| `vars.STAGING_RATE_LIMIT_CONFIG`          | Config auth-specific de staging para la paridad                     |
| `vars.PROD_RATE_LIMIT_CONFIG`             | Config auth-specific de producción para la paridad                  |
| `secrets.STAGING_URL`, `secrets.PROD_URL` | Objetivo staging y guard anti-producción                            |
| `secrets.DAST_USER_EMAIL/PASSWORD`        | Cuenta dedicada de DAST                                             |
| `secrets.E2E_SECURITY_USER_A/B_*`         | Cuentas A/B de la matriz BOLA/BFLA                                  |
| `secrets.RATE_LIMIT_TEST_EMAIL`           | Cuenta aislada de la ráfaga de rate-limit                           |

## 2. DAST Active Scan auth-aware (OWASP ZAP Automation Framework)

- **Config**: `zap-af.yaml` (raíz del repo). Se renderiza en runtime a
  `.zap-runtime/zap-af.yaml` con `${STAGING_URL}`, `${ZAP_USERNAME}`, `${ZAP_PASSWORD}`
  y se borra al terminar (`if: always()`). No versionar secretos.
- **Solo staging, NUNCA producción**: el job ejecuta
  `node scripts/ci/security-dast.mjs guard-target --target "$STAGING_URL" --staging "$STAGING_URL" --prod "$PROD_URL"`
  antes de renderizar/ejecutar. Falla en cerrado si falta STAGING_URL, si el target
  no coincide con el origen de staging, si no es `https`, si el hostname contiene
  `prod` o si staging coincide con producción. `PROD_URL` se pasa para bloquear
  cualquier colisión.
- **Límites obligatorios** (validados fail-closed por
  `security-dast.mjs validate-config`): `maxScanDurationInMins: 8`,
  `maxRuleDurationInMins: 2`, `threadPerHost: 2`, `delayInMs: 250` (rate limit).
  Si alguno falta o queda en 0/unlimited, o `threadPerHost > 2`, el job falla antes
  de escanear. Menor intensidad: `policyDefinition.defaultStrength: Low`,
  `defaultThreshold: Medium`; scope excluye endpoints destructivos (`delete`,
  `remove`, `logout`, `export`) y auth de registro/refresh/change/forgot.
- **Auth**: contexto AF `method: json` con `loginRequestUrl` `/api/v1/auth/signin`,
  `loginRequestBody` JSON y usuario dedicado (`secrets.DAST_USER_EMAIL` /
  `secrets.DAST_USER_PASSWORD`). Si faltan credenciales o el login falla, el scan
  no corre (fail-closed; no hay scan anónimo).
- **Corte de emergencia (Monitor Job Tests)**: `tests:` en el job `activeScan`
  sobre `stats.responseTime.4096` (threshold 5), `stats.responseTime.8192`
  (threshold 2) y `stats.code.500..504` 5xx (thresholds 2–5), con
  `onFail: error`. Requiere `-config stats.inMemory.enabled=true` en el comando
  ZAP (el workflow lo pasa y el validador lo exige). Si staging se degrada, el
  monitor test falla y ZAP termina el scan.
- **Veredicto**: `security-dast.mjs verdict --report reports/dast/zap-af-report.json`
  falla en cerrado si falta/invalida el reporte JSON o hay hallazgos con
  `riskcode >= 3` (high/critical).
- **Evidencia**: `evidence-security-dast-active-scan-<run_id>` con
  `reports/dast/` (HTML, JSON, SARIF), retención 30 días, `if: always()`.
- **Timeout**: job 30 min; paso ZAP 20 min. Primera ejecución: calibrar con el
  tope y lo observado (no hay cifra de duración documentada por ZAP).
- **Herramientas descartadas**: Nuclei (sin auth documentada; mucho volumen),
  Burp (Community sin scanner).
- **Toolchain**: ZAP corre vía imagen Docker `ghcr.io/zaproxy/zaproxy:2.17.1`
  (equivalente pineado a `zaproxy/zap-stable`) porque el Automation Framework
  no se distribuye como binario mise. Es la excepción documentada a mise-only.

## 3. API Security Testing (BOLA/BFLA dinámico + rate-limit burst)

- **BOLA/BFLA (`security-api-authz-ab`)**: `e2e/security/authz-ab.mjs` ejecuta
  `e2e/security/authz-matrix.json` contra staging con dos cuentas dedicadas A/B:
  - `accountA` = C01 admin → `GET /api/v1/users` y `/api/v1/events` esperan **200**.
  - `accountB` = C02 user sin `canViewEvents` → ambos esperan **403** (BFLA).
  - anónimo → ambos esperan **401**.
    Es la misma matriz rol × endpoint × código de Stage 4
    (`apps/server/tests/integration/security-functional/authorization-matrix.integration.test.ts`);
    C03 manager queda en Stage 4. Fail-closed si faltan cuentas/credenciales,
    `STAGING_URL`, si staging coincide con `PROD_URL`, o si cualquier status no es
    el esperado (incluido 200 donde se espera 403/BOLA).
    Secretos: `E2E_SECURITY_USER_A_EMAIL/PASSWORD`, `E2E_SECURITY_USER_B_EMAIL/PASSWORD`.
    Evidencia: `evidence-security-api-authz-ab-<run_id>` (JUnit + JSON), 30 días.
    Los scripts viven en `e2e/security/` (fuera de `e2e/tests/`; Playwright usa
    `testDir: './tests'` y no los descubre).
- **Rate-limit burst (`security-api-rate-limit-burst`)**: `e2e/security/rate-limit-burst.js`
  con k6:
  - métrica propia `new Counter('rate_limit_429')` y threshold
    `rate_limit_429: ['count>=1']`; **no usa `http_req_failed`** (k6 no garantiza
    que 429 cuente como fallo).
  - endpoints sensibles: login (`/api/v1/auth/signin`), OTP
    (`/api/v1/auth/verify-otp`), forgot-password (`/api/v1/auth/forgot-password`)
    y change-password (`/api/v1/auth/change-password`). El script envía la ráfaga
    a todos; el threshold global exige al menos un 429. Nota: en la app actual
    solo `/signin` y `/refresh-token` están montados; forgot/change están
    comentados y OTP no existe, por lo que esos requests devuelven 404 y el 429
    debe venir de `loginLimiter` (5 intentos fallidos/15 min por IP). El test no
    los omite: quedan enviados y documentados como gap de producto.
  - **Precondición de paridad staging = producción**: antes de la ráfaga,
    `scripts/ci/rate-limit-parity.mjs` compara `vars.STAGING_RATE_LIMIT_CONFIG` y
    `vars.PROD_RATE_LIMIT_CONFIG` (JSON con `loginLimiter`,
    `refreshTokenLimiter`, `changePasswordLimiter`, `forgotPasswordLimiter`:
    `windowMs`, `max`, `skipSuccessfulRequests`). Ignora
    `RATE_LIMIT_GLOBAL_MAX`/`RATE_LIMIT_GLOBAL_WINDOW_MS` (van después de
    `verifyToken`). Si falta config, es inválida o difiere, el job falla antes de
    correr k6. Con `--out` escribe `rate-limit-parity.json` con
    `rateLimit = loginLimiter.max`, que es la **fuente única** de la variable
    `RATE_LIMIT` (change `ci-stage7-rate-limit-burst-shape`; ya no hay
    `BURST_REQUESTS` hardcodeado).
  - **Forma de la ráfaga** (`ci-stage7-rate-limit-burst-shape`): executor
    `constant-arrival-rate`, `rate = RATE_LIMIT + RATE_LIMIT_MARGIN` (margen
    default `2`, override `vars.RATE_LIMIT_MARGIN`), `timeUnit: 1s` y duración
    acotada a **≤ 10 s** (default `5s`, override `vars.RATE_LIMIT_BURST_DURATION`).
    Es una ráfaga `límite + margen` durante pocos segundos desde una sola fuente,
    no request flooding.
  - **Cuenta/IP aislada y último del stage**: usa
    `secrets.RATE_LIMIT_TEST_EMAIL` (cuenta dedicada) y el runner efímero de
    GitHub como IP aislada; `needs: [security-api-authz-ab]` lo deja al final.
  - Evidencia: `evidence-security-api-rate-limit-burst-<run_id>` con
    `k6-summary.json` + `k6-output.log`, 30 días.
  - **Toolchain k6**: `aqua:grafana/k6` pinneado a `2.4.0` en `mise.toml` y
    `mise.lock`; el job instala con `mise exec -- k6` (`mise install --locked`).
    Local: `mise exec -- k6 version`. 42Crunch descartado (plan gratuito no
    comercial/CI Enterprise); "ZAP API scan" descartado (no documenta BOLA).

## 4. Cloud posture (Prowler, AWS account, advisory)

- **Alcance**: postura de la **cuenta AWS** únicamente (no Kubernetes CIS; eso es
  Stage 6 con kube-bench). Workflow separado `.github/workflows/scheduled-security.yml`,
  job `security-cloud-posture-prowler`.
- **Disparadores**: cron semanal (`0 3 * * 1`, distinto slot de Trivy weekly),
  `workflow_dispatch` y `push` a `main` con cambios en `infrastructure/**`.
  Los jobs semanales existentes se saltan en `push` (`if: github.event_name != 'push'`);
  Prowler corre en cron/dispatch/push (no en `merge_group`).
- **Credenciales read-only por OIDC + External ID**:
  - Rol IAM `ProwlerScan` con políticas `SecurityAudit` +
    `job-function/ViewOnlyAccess` + `prowler-additions-policy.json` (leer el JSON
    oficial de Prowler antes de aplicarlo y verificar que no incluya escritura).
  - Trust policy OIDC de GitHub restringida al repo/rama; `External ID` propio
    en la condición `sts:ExternalId`.
  - Variables: `vars.PROWLER_ROLE_ARN`, `vars.PROWLER_EXTERNAL_ID`,
    `vars.AWS_REGION` (default `us-east-1`). El job usa `id-token: write` y
    `aws-actions/configure-aws-credentials` con `role-external-id`.
  - **Bloqueo actual**: el rol aún no está provisionado (Fase 2); si
    `PROWLER_ROLE_ARN` está vacío, el preflight emite notice y marca
    `enabled=false` (no bloquea, advisory). Si el ARN existe y falta el External
    ID, falla en cerrado (configuración incompleta).
- **Ejecución**: `prowler aws -z --services s3 iam ec2 rds cloudtrail cloudwatch logs kms vpc eks -M csv html -o reports/prowler`.
  `-z`/`--ignore-exit-code-3` hace advisory los checks fallidos (exit 3) sin
  ocultar errores reales (auth/permisos). `--services` limita alcance y duración.
- **Evidencia**: `evidence-security-cloud-posture-prowler-<run_id>` con
  `reports/prowler/` (CSV + HTML), retención 90 días, para consumo directo de
  Stage 9. **Fuera de `stage7-security-complete`** (no es un `needs` del
  agregador; workflow distinto).
- **Toolchain**: Prowler CLI vía `uv tool install --python 3.12 "prowler==5.55.0"`
  (pip/uv pineado, `setup-uv` SHA-pinned); ScoutSuite descartado (stale, último
  5.14.0 mayo 2024); CNAPP runtime (Prisma/Wiz/Falco) fuera de este change
  (runtime → Stage 11).
- **Escalación advisory → blocking**: tras 2–4 semanas de baseline limpio o con
  findings aceptados, quitar `-z` (o usar `continue-on-error: false`), mover el
  job a `deploy.yml`/agregador o añadir required check del workflow programado.
  Hasta entonces el job reporta pero no bloquea.
- **Promoción advisory → blocking (definida)**:
  - **Owner**: security lead.
  - **Deadline**: 2027-01-15.
  - **Criterio de disparo**: ≥2–4 semanas de baseline limpio (o findings con
    waiver en `docs/quality/waivers.json`) y rol `ProwlerScan` provisionado con
    `vars.PROWLER_ROLE_ARN` + `vars.PROWLER_EXTERNAL_ID`.
  - **Forma de blocking**: quitar `-z` del comando `prowler aws` (así el exit
    code 3 de checks fallidos tiñe el job) y marcar el workflow programado como
    required check / job en rojo; `needs` cross-workflow no es posible en GitHub
    Actions, por eso Prowler no entra en `stage7-security-complete` y su bloqueo
    es el job programado en rojo.
  - **Si no se cumple en la fecha**: se revisa en el security lead con nueva
    fecha o se mantiene advisory documentado; el change `cd-stage9-waiver-expiry`
    consume los waivers.

## 5. Toolchain resumen

| Herramienta | Instalación en CI                                     | Motivo                               |
| ----------- | ----------------------------------------------------- | ------------------------------------ |
| ZAP AF      | Docker `ghcr.io/zaproxy/zaproxy:2.17.1` (pineado)     | Excepción: AF no tiene binario mise  |
| k6          | mise `aqua:grafana/k6@2.4.0` (`mise.lock`)            | Paridad local/CI (`mise exec -- k6`) |
| Prowler     | `uv tool install "prowler==5.55.0"` (pip/uv, pineado) | CLI Python; `setup-uv` SHA-pinned    |
