## 0. Systemic wiring (Stage 4 conventions)

- [x] 0.1 Añadir el job a `needs` de `postbuild-tests-complete` y autorizar su path-scope en
      `scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-tests`) + tests `npm run test:scripts`.
- [x] 0.2 Consumir `transfer-package` (tar → `docker load`) con polling al run de Build y presupuesto testado
      (`workflow-polling-budget.test.mjs`); no "digest publicado".
- [x] 0.3 Adoptar convención de evidencia `evidence-<job>-<run_id>` (ci-test-evidence): traces, `if: always()`.
- [x] 0.4 Resolver infra: elegir una sola vía (docker-compose/servicios + docker load del transfer-package); eliminar
      alternativas (Vercel/Qovery).
- [x] 0.4b Definir el dueño único del paso de seed determinista del entorno efímero (compartido con Schemathasis);
      documentar en la infra elegida (0.4).
- [x] 0.5 Enumerar los recorridos del subset en la spec (tabla de journeys `@critical`).
- [x] 0.6 Añadir requisito: "corre contra el artefacto del Stage 3 (transfer-package), sin rebuild".

## 1. Setup

- [x] 1.1 Definir el subset crítico de recorridos (happy paths) en Playwright (`--project=critical` o tag `@critical`).
- [x] 1.2 Configurar `trace: 'on-first-retry'` en playwright.config para el subset.
- [x] 1.3 Añadir job/step en Stage 4 (POST-BUILD) que levanta el entorno efímero y corre el subset.

## 2. Evidencia

- [x] 2.1 Subir traces como artifact con `if: always()` (convención ci-test-evidence; evidencia también en runs verdes).

## 3. Verificación

- [x] 3.1 Verificar que el subset corre en < 5 min.
- [x] 3.2 Verificar que no duplica la regresión completa del Stage 7.
- [x] 3.3 Verificar que el job completo `e2e` sigue `if: false`.

## 4. Documentación

- [x] 4.1 Documentar el subset crítico y su relación con Stage 7.
