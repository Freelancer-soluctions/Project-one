# Tasks - cd-stage10-db-expand

- [x] 1.1 Reutilizar migration-expand-guard.mjs; crear wrapper cd-stage10-db-expand.mjs.
- [x] 1.2 Añadir job cd-stage10-db-expand en deploy.yml con needs:[cd-stage10-iac-apply], if: success().
- [x] 1.3 Ejecutar migracion EXPAND contra prod (Prisma migrate deploy).
- [x] 2.1 Unit tests: expand-only -> pass; drop -> fail; apply fail -> fail.
- [x] 3.1 actionlint.
- [x] 3.2 openspec validate cd-stage10-db-expand --strict.
- [x] 4.1 Actualizar docs/ci-cd/stage-6-db-migrations.md (seccion produccion).
