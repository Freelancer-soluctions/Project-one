# Tasks - ci-stage8-resource-usage-observation

## 1. Implementación

- [x] 1.1 Añadir muestreo CPU/mem por pod (metrics-server) durante las corridas (`performance-resource-usage-observation` en `deploy.yml`; agregación en `scripts/ci/resource-usage.mjs`).
- [x] 1.2 Subir artifact de resource usage (`evidence-performance-resource-usage-<run_id>`, retención 30 días, `if: always()`).
- [x] 1.3 Condicional: I/O/pools/FDs solo si Prometheus (`secrets.PROM_URL`); si no, `"no disponible"`.

## 2. Verificación

- [ ] 2.1 Verificar artifact generado — pendiente (sin staging/EKS/metrics-server/Prometheus en este entorno; verificado con unit tests y fixtures).
- [x] 2.2 openspec validate ci-stage8-resource-usage-observation (con `--strict`).
- [x] 2.3 Actualizar docs/traceability/ci-stage8-resource-usage-observation.md
