# Tasks - ci-stage7-rate-limit-burst-shape

## 1. Implementación

- [x] 1.1 Editar e2e/security/rate-limit-burst.js: executor constant-arrival-rate, rate=RATE_LIMIT+MARGIN, duración ≤10s
- [x] 1.2 Reemplazar BURST_REQUESTS hardcodeado en deploy.yml ~1935 por RATE_LIMIT + RATE_LIMIT_MARGIN
- [x] 1.3 Tomar el límite de una sola fuente (vars/knobs de adjust-global-rate-limit vía rate-limit-parity)
- [x] 1.4 Mantener Counter rate_limit_429 + Threshold count>=1; NO usar http_req_failed

## 2. Agregador

- [x] 2.1 Registrar en stage7-security (ya existe) — sin nuevo modo

## 3. Verificación

- [ ] 3.1 Ejecutar burst contra staging con límite conocido; verificar 429 se dispara — pendiente: sin `STAGING_URL`, cuentas ni config de rate-limit en este entorno
- [x] 3.2 openspec validate ci-stage7-rate-limit-burst-shape
- [x] 3.3 Actualizar docs/traceability/ci-stage7-rate-limit-burst-shape.md
