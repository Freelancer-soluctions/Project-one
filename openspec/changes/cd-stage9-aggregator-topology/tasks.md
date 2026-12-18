# Tasks - cd-stage9-aggregator-topology

## 1. Script

- [x] 1.1 Añadir los 5 modos a `ALLOWED_SKIP` (con `new Set()` vacío) en `scripts/ci/stage-aggregator-verdict.mjs`.
- [x] 1.2 Añadir los 5 modos a `MODE_LABELS`.
- [x] 1.3 Añadir los 5 modos al JSDoc del parámetro `mode`.
- [x] 1.4 Añadir los 5 modos al help text (`--help`).
- [ ] 1.5 Añadir `stage9-complete` al set de modos "raíz" si aplica.

## 2. Tests

- [ ] 2.1 Añadir casos en `stage-aggregator-verdict.test.mjs` para cada modo (success → 0, failure → 1, cancelled → 1, skip → 0).

## 3. Workflow

- [ ] 3.1 Añadir región `STAGE 9 AGGREGATORS` en `.github/workflows/deploy.yml` con los 5 jobs, `if: ${{ always() }}`, `timeout-minutes: 5`, step de verdict.
- [ ] 3.2 Enganchar `stage9-complete` al agregador raíz del deploy.
- [ ] 3.3 Verificar con `actionlint`.

## 4. Verificación

- [ ] 4.1 `node scripts/ci/stage-aggregator-verdict.mjs --mode stage9-testing ...` smoke test.
- [ ] 4.2 `npm test` (unit) en el paquete que cubre el script.
- [ ] 4.3 `openspec validate cd-stage9-aggregator-topology --strict`.
- [ ] 4.4 Actualizar `docs/CONTEXT-CICD.md` §3.3 y `docs/ci-cd/ci-cd-pipeline-empresarial.md` §71.3.

## 5. Documentación

- [ ] 5.1 Añadir filas de los 5 agregadores en `docs/CONTEXT-CICD.md` §3.3.
- [ ] 5.2 Actualizar §71.3 (mapeo OpenSpec) con el estado "implementado".
