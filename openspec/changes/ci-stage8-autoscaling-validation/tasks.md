# Tasks - ci-stage8-autoscaling-validation

## 1. Implementación

- [x] 1.1 Crear job de auto-scaling validation (condicional HPA)
- [x] 1.2 Verificar HPA staging idéntico a prod con behavior explícito
- [x] 1.3 Medir decisión escalar -> réplicas Ready -> p95 recuperado; scale-in
- [x] 1.4 Registrar "nivel nodo NO validado" si aplica

## 2. Agregador

- [x] 2.1 Registrar en stage8-performance con authorized conditional skip (N/A)

## 3. Verificación

- [ ] 3.1 Ejecutar con HPA habilitado; verificar métricas — pendiente (sin staging/EKS/Prometheus en este entorno)
- [x] 3.2 openspec validate ci-stage8-autoscaling-validation
- [x] 3.3 Actualizar docs/traceability/ci-stage8-autoscaling-validation.md
