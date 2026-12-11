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

## 6. Alineación

- Misma convención que `ci-build-scan-evidence` en principios (fail-closed, contenido mínimo, insumo de Stage 9).
- `ci-build-scan-evidence` usa atestación `cosign-vuln` a GHCR (no artifacts nombrados ni retention-days); la alineación
  es de principios, no de naming literal.

## 7. Flaky protected paths (§23.3)

Los security gates y contract tests NO se cuarentenan (protected paths: auth, pagos, migraciones DB, contract tests,
security gates). Los demás tests siguen la política de cuarentena (caducidad ≤3 meses, DRI + issue, salida
fix/remove/bajar de nivel, umbral 95% pass-rate).
