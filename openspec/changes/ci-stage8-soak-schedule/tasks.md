# Tasks - ci-stage8-soak-schedule

## 1. Implementación

- [ ] 1.1 Crear workflow soak (cron semanal/mensual o workflow_dispatch)
- [ ] 1.2 Implementar k6 soak con carga promedio sostenida (<=6h/job)
- [ ] 1.3 Añadir gate de memoria (working set) tras calentamiento + derivas p95/error

## 2. Agregador

- [ ] 2.1 Registrar en stage8-performance

## 3. Verificación

- [ ] 3.1 Ejecutar soak; verificar memoria estable
- [ ] 3.2 openspec validate ci-stage8-soak-schedule
- [ ] 3.3 Actualizar docs/traceability/ci-stage8-soak-schedule.md
