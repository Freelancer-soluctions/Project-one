## 1. Spec update

- [ ] 1.1 Documentar la caja completa de migraciones Stage 4 (DB vacía + suite post-migrate + upgrade ENMASCARADO → Stage 6).

## 2. Coverage de integración (G9)

- [ ] 2.1 Extender `check-coverage.mjs --type integration` al suite `test-integration`.
- [ ] 2.2 Cablear umbral de cobertura de integración en CI.

## 3. Wiring

- [ ] 3.1 Añadir el job al agregador `postbuild-tests-complete.needs`.

## 4. Verificación

- [ ] 4.1 `openspec validate db-contract-testing-update --strict`.
