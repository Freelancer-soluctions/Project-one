# Tasks - ci-stage7-aws-approval-guard

## 1. Implementación

- [ ] 1.1 Añadir guard `if: vars.AWS_PENTEST_APPROVAL_REF != ''` a jobs DAST active y burst en deploy.yml
- [ ] 1.2 Documentar precondición en §67.1 (ya aplicada) y fila en §67.3
- [ ] 1.3 Añadir vars.AWS_PENTEST_APPROVAL_REF a la documentación de variables requeridas

## 2. Verificación

- [ ] 2.1 Con var vacía: jobs skip y stage7-security tinted
- [ ] 2.2 Con var set: jobs ejecutan
- [ ] 2.3 openspec validate ci-stage7-aws-approval-guard
- [ ] 2.4 Actualizar docs/traceability/ci-stage7-aws-approval-guard.md
