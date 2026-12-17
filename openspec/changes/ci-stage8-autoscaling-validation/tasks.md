# Tasks - ci-stage8-autoscaling-validation

## 1. Implementación

- [ ] 1.1 Crear job de auto-scaling validation (condicional HPA)
- [ ] 1.2 Verificar HPA staging idéntico a prod con behavior explícito
- [ ] 1.3 Medir decisión escalar -> réplicas Ready -> p95 recuperado; scale-in
- [ ] 1.4 Registrar "nivel nodo NO validado" si aplica

## 2. Agregador

- [ ] 2.1 Registrar en stage8-performance con authorized conditional skip (N/A)

## 3. Verificación

- [ ] 3.1 Ejecutar con HPA habilitado; verificar métricas
- [ ] 3.2 openspec validate ci-stage8-autoscaling-validation
- [ ] 3.3 Actualizar docs/traceability/ci-stage8-autoscaling-validation.md
