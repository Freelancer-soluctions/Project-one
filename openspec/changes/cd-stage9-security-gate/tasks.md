# Tasks - cd-stage9-security-gate

## 1. Implementación

- [ ] 1.1 Crear job que descarga artifacts Stage 7 SECURITY (DAST + Prowler)
- [ ] 1.2 Emitir veredicto fail-closed por severidad threshold
- [ ] 1.3 Configurar threshold (default 0 críticos/altos)

## 2. Agregador

- [ ] 2.1 Registrar en stage9-\* aggregator (a crear)

## 3. Verificación

- [ ] 3.1 Ejecutar con artifacts presentes; verificar veredicto
- [ ] 3.2 openspec validate cd-stage9-security-gate
- [ ] 3.3 Actualizar docs/traceability/cd-stage9-security-gate.md
