# Tasks - ci-stage8-security-rate-limit-load

## 1. Implementación

- [ ] 1.1 Añadir contador de 429 esperados vs inesperados en load/spike jobs
- [ ] 1.2 Distinguir por identidad de prueba (usuario/token)
- [ ] 1.3 Endpoints con identidad: k6 con varias identidades; sin identidad: 1 IP, tasa < límite
- [ ] 1.4 Exención solo por cabecera secreta en scope-down de staging (registrada en manifiesto)

## 2. Agregador

- [ ] 2.1 Registrar en stage8-performance/stage8-complete como job condicional (N/A si no hay rate-limit)

## 3. Verificación

- [ ] 3.1 Ejecutar load/spike con rate-limit activo; verificar sin 429 inesperados
- [ ] 3.2 openspec validate ci-stage8-security-rate-limit-load
- [ ] 3.3 Actualizar docs/traceability/ci-stage8-security-rate-limit-load.md
      """
