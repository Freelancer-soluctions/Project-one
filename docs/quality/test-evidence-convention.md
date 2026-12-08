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

## 4. Upload

- `if: always()` (evidencia incluso en fallo).
- `permissions: pull-requests: write` cuando se publique resumen en el PR.
- Naming y retención según las secciones 1 y 2.

## 5. Consumo en Stage 9

El Compliance evidence archive (Stage 9) consume estos artifacts como insumo del audit trail. Bloqueado hasta que
Stage 9 exista o se defina un contrato o interface documentado.

## 6. Alineación

- Misma convención que `ci-build-scan-evidence` en principios (fail-closed, contenido mínimo, insumo de Stage 9).
- `ci-build-scan-evidence` usa atestación `cosign-vuln` a GHCR (no artifacts nombrados ni retention-days); la alineación
  es de principios, no de naming literal.

## 7. Flaky protected paths (§23.3)

Los security gates y contract tests NO se cuarentenan (protected paths: auth, pagos, migraciones DB, contract tests,
security gates). Los demás tests siguen la política de cuarentena (caducidad ≤3 meses, DRI + issue, salida
fix/remove/bajar de nivel, umbral 95% pass-rate).
