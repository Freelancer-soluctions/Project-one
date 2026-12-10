## 1. Spec update

- [ ] 1.1 Documentar la caja completa de migraciones Stage 4 (DB vacía + suite post-migrate + upgrade ENMASCARADO → Stage 6).

## 2. Cobertura de integración (solo recolección, sin umbral absoluto — Fowler)

- [ ] 2.1 Añadir script `test:coverage:integration` en `apps/server/package.json` (vitest --coverage con reporter lcov).
- [ ] 2.2 Configurar `reportsDirectory` separado (ej. `tests/coverage-integration`) para no pisar `tests/coverage` (unitario).
- [ ] 2.3 Añadir reporter `lcov` a `apps/server/vitest.config.ts` (hoy solo text+json-summary).
- [ ] 2.4 Subir artefacto propio (`coverage-integration-server`, `if-no-files-found: warn`) con `if: always()`.
- [ ] 2.5 Semántica TIA: recolectar solo en `scope=full` (precedente ci.yml D18, umbral/colección solo en scope=full; parcial → marcador advisory).
- [ ] 2.6 Declarar contrato de artefacto consumidor (nombre, path, formato lcov) para `ci-stage4-sonar-quality-gate`.
- [ ] 2.7 Modificar job `test-integration` en ci.yml: invocar `test:coverage:integration` (o flag `--coverage`) + step `upload-artifact` `coverage-integration-server` con `if: always()` y `if-no-files-found: warn`.
- [ ] 2.8 Modificar `coverage-policy.mjs`/`check-coverage.mjs` para tratar `--type integration` como modo presence-only (sin `selectThresholds`/`validateObjective`); añadir casos a `check-coverage.test.mjs` y ejecutar `npm run test:scripts`.

## 3. Wiring

- [ ] 3.1 Documentar que `test-integration` ya está en `postbuild-tests-complete.needs` (ci.yml) — no-op, no se añade job nuevo.

## 4. Verificación

- [ ] 4.1 `openspec validate db-contract-testing-update --strict`.
