# Tasks - cd-stage10-db-expand

- [ ] 1.1 Reutilizar migration-expand-guard.mjs; crear wrapper cd-stage10-db-expand.mjs.
- [ ] 1.2 Añadir job cd-stage10-db-expand en deploy.yml con needs:[cd-stage10-iac-apply], if: success().
- [ ] 1.3 Ejecutar migracion EXPAND contra prod (Prisma migrate deploy).
- [ ] 2.1 Unit tests: expand-only -> pass; drop -> fail; apply fail -> fail.
- [ ] 3.1 actionlint.
- [ ] 3.2 openspec validate cd-stage10-db-expand --strict.
- [ ] 4.1 Actualizar docs/ci-cd/stage-6-db-migrations.md (seccion produccion).
