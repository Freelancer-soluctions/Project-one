# Tasks - ci-stage7-aws-approval-guard

## 1. Implementación

- [x] 1.1 Añadir guard `if: vars.AWS_PENTEST_APPROVAL_REF != ''` a jobs DAST active y burst en deploy.yml
- [x] 1.2 Documentar precondición en §67.1 (ya aplicada) y fila en §67.3
- [x] 1.3 Añadir vars.AWS_PENTEST_APPROVAL_REF a la documentación de variables requeridas

## 2. Verificación

- [x] 2.1 Con var vacía: jobs skip y stage7-security tinted
- [x] 2.2 Con var set: jobs ejecutan
- [x] 2.3 openspec validate ci-stage7-aws-approval-guard
- [x] 2.4 Actualizar docs/traceability/ci-stage7-aws-approval-guard.md
