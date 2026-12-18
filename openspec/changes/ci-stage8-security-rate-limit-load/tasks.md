# Tasks - ci-stage8-security-rate-limit-load

## 1. Implementación

- [x] 1.1 Añadir contador de 429 esperados vs inesperados en load/spike jobs — load implementado; helper `e2e/performance/rate-limit-load.js` listo para integrar en spike cuando exista `ci-stage8-spike-test-gate`
- [x] 1.2 Distinguir por identidad de prueba (usuario/token)
- [x] 1.3 Endpoints con identidad: k6 con varias identidades; sin identidad: 1 IP, tasa < límite
- [x] 1.4 Exención solo por cabecera secreta en scope-down de staging (registrada en manifiesto)

## 2. Agregador

- [x] 2.1 Registrar en stage8-performance/stage8-complete como job condicional (N/A si no hay rate-limit)

## 3. Verificación

- [ ] 3.1 Ejecutar load/spike con rate-limit activo; verificar sin 429 inesperados — pendiente (sin staging/secretos/rate-limit real en este entorno)
- [x] 3.2 openspec validate ci-stage8-security-rate-limit-load
- [x] 3.3 Actualizar docs/traceability/ci-stage8-security-rate-limit-load.md
