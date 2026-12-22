# Tasks - ci-stage8-soak-schedule

## 1. Implementación

- [x] 1.1 Crear workflow soak (cron semanal/mensual o workflow_dispatch)
- [x] 1.2 Implementar k6 soak con carga promedio sostenida (<=6h/job)
- [x] 1.3 Añadir gate de memoria (working set) tras calentamiento + derivas p95/error

## 2. Agregador

- [x] 2.1 Registrar en stage8-performance

## 3. Verificación

- [ ] 3.1 Ejecutar soak; verificar memoria estable — pendiente (sin staging/EKS/Prometheus en este entorno)
- [x] 3.2 openspec validate ci-stage8-soak-schedule
- [x] 3.3 Actualizar docs/traceability/ci-stage8-soak-schedule.md
