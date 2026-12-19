# Convención de evidencia de tests (Stage 4 — POST-BUILD INTEGRATE)

> Convención centralizada para la producción de evidencia (JUnit + traces/capturas) como artifact en todos los jobs de
> Stage 4 del pipeline CI/CD. Definida por el change `ci-test-evidence` y referenciada por los 7 changes de Stage 4.
> Alineada con `ci-build-scan-evidence` en principios (fail-closed, contenido mínimo, insumo de Stage 9), no en naming
> literal (build-scan-evidence usa atestación `cosign-vuln` a GHCR).

## 1. Naming

`evidence-<job>-<run_id>` (ej. `evidence-schemathesis-12345678`, `evidence-a11y-gate-12345678`).

## 2. Retención

- **Debugging**: ≤400 días en artifacts de GitHub Actions (tope de la plataforma).
- **Compliance (7 años, SOC2/ISO 27001)**: export a almacén inmutable externo (S3 Object Lock / OCI registry).
  No `retention-days: 2555` en GitHub Actions.

## 3. Contenido mínimo por tipo de job

| Tipo de job                                   | Contenido mínimo                                                   |
| --------------------------------------------- | ------------------------------------------------------------------ |
| Tests (integración, E2E, seguridad funcional) | JUnit XML + traces/capturas (Playwright `trace: 'on-first-retry'`) |
| Visual regression                             | PNGs de diff + JUnit                                               |
| Accesibilidad (a11y)                          | JSON de violaciones axe (impact, rule-id, target, html) + JUnit    |
| Schemathesis                                  | JUnit (`--report junit`) + resumen de cobertura                    |
| Contratos (Pact)                              | JUnit del consumer + JUnit del provider (generado por el wrapper)  |
| Boot smoke                                    | Logs del contenedor (no produce JUnit)                             |

## 4. Upload

- `if: always()` (evidencia incluso en fallo).
- `permissions: pull-requests: write` cuando se publique resumen en el PR.
- Naming y retención según las secciones 1 y 2.

### 4.1 Jobs cubiertos hoy

| Job (`ci.yml`)           | Evidencia subida                                            | Estado                                         |
| ------------------------ | ----------------------------------------------------------- | ---------------------------------------------- |
| `test-integration`       | `reports/junit.xml` + `reports/tia-scope.txt`               | Activo                                         |
| `test-smoke`             | `reports/junit.xml`                                         | Activo                                         |
| `image-boot-smoke`       | `image-boot-smoke.log` (logs del contenedor, sin JUnit)     | Activo                                         |
| `a11y-gate`              | `a11y-reports/` (violaciones axe + summary del ratchet)     | Activo (change `ci-a11y-gate`)                 |
| `visual-regression`      | `visual-reports/` (JUnit + PNGs actual/expected/diff)       | Activo (change `ci-visual-regression`)         |
| `schemathesis-blackbox`  | `schemathesis-report/junit.xml` + `schema-coverage.html`    | Activo (change `ci-schemathasis-blackbox`)     |
| `security-functional`    | `reports/junit-security-functional.xml`                     | Activo (change `ci-security-functional`)       |
| `image-secret-scan`      | `trivy-image-secret.sarif`                                  | Activo (change `ci-stage4-image-security`)     |
| `container-hardening`    | `trivy-cis-report.json`                                     | Activo (change `ci-stage4-image-security`)     |
| `zap-baseline`           | `zap-report.html` + `zap-report.xml` + `zap-report.json`    | Activo (change `ci-zap-baseline`)              |
| `contract-pact`          | `reports/junit-contract-pact.xml`                           | Activo (change `ci-contract-pact`)             |
| `contract-pact-consumer` | `reports/junit-contract-pact-consumer.xml`                  | Activo (change `ci-contract-pact`)             |
| `client-sonarqube`       | `sonar-report/` (alert_status)                              | Activo (change `ci-stage4-sonar-quality-gate`) |
| `server-sonarqube`       | `sonar-report/` (alert_status)                              | Activo (change `ci-stage4-sonar-quality-gate`) |
| `e2e-critical`           | `reports/junit-e2e-critical.xml` + traces del subset        | Activo (change `ci-e2e-ephemeral-critical`)    |
| `e2e`                    | `reports/junit-e2e.xml` + `test-results/` (traces/capturas) | Job `if: false`; emite al reactivarse          |

Los jobs de Stage 4 nuevos adoptan esta convención en su propio change. Quedan fuera de §4.1 los jobs de
calidad/seguridad (lint, typecheck, SAST/SCA), los unit tests (pre-build) y `ci-stage4-image-security`, que
tiene su propia evidencia de escaneo (`ci-build-scan-evidence`).

## 5. Consumo en Stage 9 (contrato documentado)

El Compliance evidence archive (Stage 9) aún no existe, así que se fija este contrato/interface mínimo en lugar de
implementar el consumidor:

- **Descubrimiento**: artifacts cuyo nombre empieza por `evidence-`; el sufijo `<run_id>` identifica el run del
  pipeline que los produjo.
- **Descarga**: `gh run download <run_id> -p 'evidence-*'` (o la API `actions/artifacts` del run).
- **Formato**: JUnit XML, PNGs de diff, JSON de violaciones axe y logs `.log`; sin formatos propietarios.
- **Retención**: GitHub Actions conserva ≤400 días; el export a almacén inmutable (S3 Object Lock / OCI registry)
  que cubre los 7 años de SOC2/ISO 27001 es responsabilidad del Stage 9 / infraestructura fuera de este change.
- **Integridad**: `upload-artifact@v4+` es inmutable por nombre y run, así que el Stage 9 puede tratar el artifact como
  evidencia no modificable una vez subido.

### 5.1 Acceptance record de Stage 7 (consumo por Stage 9)

Change `ci-stage7-acceptance-record`: Stage 9 consume el Acceptance record de Stage 7 sin repetir UAT.

- **Naming**: `acceptance-record-<run_id>` (producido por `governance-acceptance-record`), retención **90 días**.
- **Contenido**: `acceptance-record.json` (formato `kind: "stage7-acceptance-record"`, `version: 1`, `complete`,
  `automated.requirements[]` con `{id, description, covered, passed, tests}`, `manual` con
  `{approvedBy, approvedAt, checklist[], approver, approver_actor, timestamp}`, `author`,
  `sodException` (o `null`), `missing[]`, `generatedAt`), más el checklist firmado
  `docs/quality/uat-signoff.json` y el manifiesto `e2e/uat/uat-requirements.json`.
- **SoD**: si el aprobador coincide con el autor del cambio, `acceptance-record.json` trae
  `sodException` con formato waiver register (`id`, `type: "sod-exception"`, `description`, `owner`,
  `deadline` = fecha de aprobación + 90 días, `reason` AC-5, `created`, `approver`,
  `approver_actor`, `timestamp`, `mandatory`). Stage 9 lo recibe en el mismo artifact y
  `--verify` falla cerrado si falta cuando aprobador = autor o si falta `owner`/`deadline`/`reason`.
- **Generación fail-closed**: `scripts/ci/acceptance-record.mjs` exige que cada requisito del manifiesto tenga al
  menos un test Playwright etiquetado `@RN-xxx` pasado en `evidence-e2e-regression-<run_id>` (sin fallos/skips) y que
  el checklist manual esté firmado (`approvedBy`, `approvedAt` ISO y todos los ítems `checked=true`). El job usa el
  Environment `staging-acceptance` (required reviewers) como aprobación manual con trazabilidad.
- **Consumo Stage 9**: `deploy-production` descarga `acceptance-record-<run_id>` y ejecuta
  `node scripts/ci/acceptance-record.mjs --verify acceptance-input/.../acceptance-record.json`; si el artifact falta
  o el record no es completo, falla antes de desplegar (fail-closed). No re-ejecuta UAT.
- **Descubrimiento/descarga**: `gh run download <run_id> -n acceptance-record-<run_id>` (o API `actions/artifacts`).
  El artifact es inmutable por nombre/run; su export a almacén de 7 años sigue el mismo criterio que §5.

### 5.2 Artefactos de seguridad de Stage 7 (consumo por Stage 9)

Changes `ci-stage7-dast-active-scan`, `ci-stage7-api-security-testing` y
`ci-stage7-cloud-posture-prowler`:

- `evidence-security-dast-active-scan-<run_id>`: `reports/dast/` con HTML, JSON y
  SARIF de ZAP AF (retención 30 días). Un hallazgo critical/high hace fallar el job.
- `evidence-security-api-authz-ab-<run_id>`: JUnit
  `junit-security-api-authz-ab.xml` + JSON `security-api-authz-ab.json` de la
  matriz A/B BOLA/BFLA (retención 30 días).
- `evidence-security-api-rate-limit-burst-<run_id>`: `k6-summary.json` +
  `k6-output.log` del burst de rate-limit (retención 30 días).
- `evidence-security-cloud-posture-prowler-<run_id>`: reporte CSV + HTML de
  Prowler sobre la cuenta AWS, en workflow separado `scheduled-security.yml`
  (retención 90 días, advisory).
- **Consumo**: `gh run download <run_id> -n <artifact>` (o API `actions/artifacts`).
  Stage 9 lee estos artifacts directamente; Prowler corresponde al último run
  programado de `scheduled-security.yml`. No sustituyen al `acceptance-record-<run_id>`
  (§5.1), que es el gate de aprobación de UAT.

### 5.3 Verificación del record en Stage 9 (UAT / Acceptance gate)

Change `cd-stage9-acceptance-verification` (topología `cd-stage9-aggregator-topology`); caja verificada en
`docs/ci-cd/ci-cd-pipeline-empresarial.md` §71. Stage 9 **verifica**, no repite UAT:

- **Descarga**: mismo run (Stage 7 y Stage 9 en `deploy.yml`) vía `github.run_id` + `needs:` +
  `actions/download-artifact` con `permissions: actions: read`. Si se separaran workflows: `run-id` +
  `github-token: ${{ github.token }}` (o `gh run download <run_id> -n <artifact>`; `artifact-ids` evita
  colisiones de nombre).
- **Integridad**: recalcula SHA-256 de cada archivo del artifact y lo compara con el manifiesto de Stage 7;
  falta o distinto → FAIL (fail-closed).
- **Disponibilidad**: artifact/run vencido por retención → FAIL (fail-closed); la copia duradera la hace
  `cd-stage9-evidence-archive` (verificar hashes contra el manifiesto antes de bloquear).
- **Enlace exacto**: commit SHA + digest SHA-256 del manifiesto == candidato que Stage 10 desplegará (mismo
  digest, sin rebuild); difiere → FAIL.
- **Vigencia**: edad máxima del record = 30 d (`vars.STAGE9_RECORD_MAX_AGE_DAYS`); commit nuevo o digest
  distinto invalida el record (diseño propio, §71.5).
- **SoD**: si `approvedBy == author`, debe existir la excepción registrada en el registro de Stage 7; el gate
  solo verifica su existencia.
- **Hotfix**: el gate nunca se salta; checklist reducido + post-revisión ≤5 días hábiles (§71.5).
- **Completitud**: checklist firmado, aprobador nombrado, criterios de aceptación definidos ANTES (IDs de requisito
  del PRD), sin ítems pendientes. Falta cualquiera → FAIL.
- **Waivers**: ninguno vencido en el registro de Stage 7. Vencido → FAIL (lectura read-only; producción del registro
  es de `cd-stage9-waiver-expiry`).
- **Rechazo**: un record "rejected" se conserva y bloquea.
- **Salida**: veredicto PASS/FAIL + referencia al record → GOVERNANCE de Stage 9 (consolidación de audit trail +
  Compliance evidence archive); registrado en `stage9-testing`. Topología: `cd-stage9-aggregator-topology` (modos en
  el script; 5 jobs agregadores y `stage9-complete` → `deploy-production.needs` en `deploy.yml`; ver `docs/ci-cd/stage9-aggregator-topology.md`).

## 6. Alineación

- Misma convención que `ci-build-scan-evidence` en principios (fail-closed, contenido mínimo, insumo de Stage 9).
- `ci-build-scan-evidence` usa atestación `cosign-vuln` a GHCR (no artifacts nombrados ni retention-days); la alineación
  es de principios, no de naming literal.

## 7. Flaky protected paths (§23.3)

Los security gates y contract tests NO se cuarentenan (protected paths: auth, pagos, migraciones DB, contract tests,
security gates). Los demás tests siguen la política de cuarentena (caducidad ≤3 meses, DRI + issue, salida
fix/remove/bajar de nivel, umbral 95% pass-rate).
