## 1. Spec update

- [ ] 1.1 Documentar la caja completa de migraciones Stage 4 (DB vacía + suite post-migrate + upgrade ENMASCARADO → Stage 6).

## 2. Cobertura de integración (solo recolección, sin umbral absoluto — Fowler)

- [ ] 2.1 Añadir script `test:coverage:integration` en `apps/server/package.json` (vitest --coverage con reporter lcov).
- [ ] 2.2 Configurar `reportsDirectory` separado (ej. `tests/coverage-integration`) para no pisar `tests/coverage` (unitario).
- [ ] 2.3 Añadir reporter `lcov` a `apps/server/vitest.config.ts` (hoy solo text+json-summary).
- [ ] 2.4 Subir artefacto propio (`coverage-integration-server`, `if-no-files-found: warn`) con `if: always()`.
- [ ] 2.5 Definir semántica TIA: recolectar solo en `scope=full` (o aceptar parcial con marcador), documentar en design.
- [ ] 2.6 Declarar contrato de artefacto consumidor (nombre, path, formato lcov) para `ci-stage4-sonar-quality-gate`.
- [ ] 2.7 `check-coverage.mjs --type integration` solo validación de presencia/parseo del reporte (NUNCA thresholds).

## 3. Wiring

- [ ] 3.1 Añadir el job al agregador `postbuild-tests-complete.needs`.

## 4. Verificación

- [ ] 4.1 `openspec validate db-contract-testing-update --strict`.
