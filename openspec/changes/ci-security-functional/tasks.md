## 0. Systemic wiring (Stage 4 conventions)

- [ ] 0.1 Añadir el job a `needs` de `postbuild-tests-complete` y autorizar su path-scope (`repo-discovery.outputs.server|shared`)
      en `scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-tests`) + tests `npm run test:scripts`.
- [ ] 0.2 Declarar dependencia explícita a `ci-testcontainers` (o reutilizar el servicio PG de `test-integration`) + task de
      migración/seed de fixtures.
- [ ] 0.3 Definir en la spec la frontera IDOR-funcional (Stage 4) vs BOLA-dinámico (Stage 7).
- [ ] 0.4 Separar escenarios 401 vs 403.
- [ ] 0.5 Demarcar con Schemathasis: Schemathesis = contrato/shape (401/403); security-functional = lógica de permisos.
- [ ] 0.6 Adoptar convención de evidencia `evidence-<job>-<run_id>` (ci-test-evidence).

## 1. Setup

- [ ] 1.1 Crear fixtures de authz (usuarios admin/user/manager con JWT y roles C01/C02/C03).
- [ ] 1.2 Crear suite de autorización (supertest) con casos A01/BFLA.

## 2. Regresión por vuln corregida (SSDF PW.8.2)

- [ ] 2.1 Definir convención: cada vuln corregida añade un test vinculado al issue.
- [ ] 2.2 Añadir los tests de regresión existentes (si hay vulns ya corregidas) al suite.

## 3. CI

- [ ] 3.1 Añadir job en Stage 4 (POST-BUILD, backend) que corre el suite de seguridad funcional.

## 4. Verificación

- [ ] 4.1 Verificar que el suite corre en < 2 min.
- [ ] 4.2 Verificar que BOLA dinámico está en Stage 7, no aquí.

## 5. Documentación

- [ ] 5.1 Documentar la convención de regresión por vuln y el vínculo a issues.
