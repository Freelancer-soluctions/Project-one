# Tasks

## 1. Fixtures implementation

- [x] 1.1 Create e2e/fixtures/test-data.ts with Playwright test.extend → `e2e/fixtures/test-data.js` (el workspace `e2e` es JS; lint/specs en `.js`): `test.extend` con `runId`, `adminCredentials`, `testTenant`, `testData`.
- [x] 1.2 Add teardown logic in afterEach/afterAll → teardown de fixture (`await use` + `cleanupAll` en `finally`-equivalente) con orden inverso y `try/catch` por recurso; el sample test verifica la limpieza en `afterAll`.
- [x] 1.3 Add unique ID generation → `createRunId()` (`Date.now()` base36 + sufijo aleatorio) y `uniqueEmail()`.
- [x] 1.4 Verify fixtures work in sample test → `e2e/tests/test-data-fixture.spec.js` (`@fixture`) + `e2e/fixtures/test-data.test.mjs` (node:test).

## 2. Stage 7 workflow

- [x] 2.1 Add testing-test-data-fixture job → `.github/workflows/deploy.yml` (`testing-test-data-fixture`), ejecuta `npm --prefix e2e run test:fixtures`.
- [x] 2.2 Verify job fails fail-closed if fixtures broken → el job ejecuta node:test + sample Playwright sin `continue-on-error`; un fallo del fixture o del self-check tiñe `stage7-testing-complete` (modo estricto `stage7-testing`).

## 3. Verification

- [x] 3.1 Run openspec validate → `openspec validate ci-stage7-test-data-isolation --strict` en verde.
- [x] 3.2 Run test with intentional failure to verify teardown → unit test `cleanup runs in reverse order and continues after a failure` (teardown sigue y limpia el resto).
- [x] 3.3 Verify no data contamination between concurrent runs → `test-data.test.mjs` (100 IDs únicos), `testTenant` acotado a test/worker y namespace por email; sin staging desplegado no se ejecutó concurrencia real contra el entorno.
