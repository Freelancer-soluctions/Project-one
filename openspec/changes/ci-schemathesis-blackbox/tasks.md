## 0. Systemic wiring (Stage 4 conventions)

- [ ] 0.1 Añadir el job a `needs` de `postbuild-tests-complete` y autorizar su path-scope en
      `scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-tests`) + tests `npm run test:scripts`.
- [ ] 0.2 Consumir `transfer-package` (tar → `docker load`) con polling al run de Build y presupuesto testado
      (`workflow-polling-budget.test.mjs`); no "digest publicado".
- [ ] 0.3 Adoptar convención de evidencia `evidence-<job>-<run_id>` (ci-test-evidence): JUnit + traces, `if: always()`,
      retención ≤400 días GH + export externo 7 años.
- [ ] 0.4 Servicios: postgres (+ Floci si aplica), migración + seed determinista, credenciales de auth del test.
- [ ] 0.5 Ajustar `fail-on` o el entorno (rate-limit desactivado/elevado en test) para no auto-fallar.

## 1. Setup del job

- [ ] 1.1 Añadir job `schemathesis` en Stage 4 (POST-BUILD) de `ci.yml`, con `needs: [build]` (o el agregador post-build).
- [ ] 1.2 Levantar la imagen del Stage 3 por digest (no rebuild) en un contenedor efímero con healthcheck.
- [ ] 1.3 Ejecutar `schemathesis run` con `--seed`, `--report junit`, `fail-on` warnings.
- [ ] 1.4 Añadir permiso `pull-requests: write` para el resumen de cobertura en el PR.
- [ ] 1.5 Sembrar identificadores válidos (overrides/fixtures de path params con IDs reales) para evitar `missing_test_data` por IDs inexistentes.

## 2. Evidencia

- [ ] 2.1 Subir el reporte JUnit como artifact con `if: always()` y retención corta.

## 3. Verificación

- [ ] 3.1 Verificar fail-closed (exit 1 y 2) con un caso de fallo controlado.
- [ ] 3.2 Verificar reproducibilidad con `--seed` fijo.
- [ ] 3.3 Verificar que el resumen de cobertura se publica en el PR.
- [ ] 3.4 Verificar run verde con datos sembrados (0 warnings) y evidencia en el JUnit.

## 4. Documentación

- [ ] 4.1 Documentar el job en `docs/ci-cd/` y la regla de `fail-on` warnings.
