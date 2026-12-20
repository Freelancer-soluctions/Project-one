# Tasks - cd-stage10-cdn-invalidation

- [x] 1.1 Crear job cd-stage10-cdn-invalidation en deploy.yml con needs:[cd-stage10-canary-analysis-rollback], if: success(). Semantica advisory: exit 0 + warning en fallo; no bloquea el release ni salta el gate smoke.
- [x] 1.2 Implementar invalidacion de paths no versionados via aws cloudfront create-invalidation.
- [x] 1.3 Contador de paths vs 1.000 gratis/mes.
- [x] 1.4 Registrar N/A si no CloudFront.
- [x] 2.1 Smoke test: invalidacion de path no versionado -> ok.
- [x] 3.1 actionlint.
- [x] 3.2 openspec validate cd-stage10-cdn-invalidation --strict.
- [x] 4.1 Actualizar docs/traceability/cd-stage10-cdn-invalidation.md.
