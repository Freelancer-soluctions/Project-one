# Stage 11 — Synthetic Monitoring Activation

Change `cd-stage11-synthetic-activation`. El scaffolding viene de
`ci-stage7-synthetic-monitoring`. Este change solo activa el cron en Stage 11.

## 0. Frontera con Stage 10 TESTING

Synthetic Monitoring (Stage 11) reutiliza la suite `@smoke` contra producción cada 6 h como monitoreo continuo.
Los **Production Smoke Tests** de Stage 10 (`@smoke-prod`, solo lectura) son un subconjunto de `@smoke` que se
ejecuta **una sola vez** tras el 100% promovido + invalidación de CDN, como gate de release (PASS/FAIL → Deployment
event record; fallo → rollback [FF]). Stage 11 no es gate de release: es observabilidad continua y puede disparar
alertas/incidentes, pero no revierte el deploy. Ver `docs/ci-cd/ci-cd-pipeline-empresarial.md` §14.10.

## 1. Regla

Stage 11 es dueño de la activación de synthetic monitoring:

- Workflow `.github/workflows/synthetic-monitoring.yml` programado con
  Playwright `@smoke` contra producción cada 6 h (`0 */6 * * *`).
- Job gateado por `if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'`. Si la
  variable no vale `true`, el cron no ejecuta el job.
- Presupuesto: 4 runs/día × 30 días × ~5 min = **~600 min/mes** (≤ 2.000
  min/mes). Cada hora serían 3.600 min/mes y el probe falla en cerrado.
- **Checkly Hobby no es para producción**: sus términos solo cubren proyectos
  personales y aprendizaje. Decisión documentada en
  `docs/ci-cd/stage7-governance.md` §2.

## 2. Activación

1. `schedule:` con `- cron: '0 */6 * * *'` ya está descomentado en
   `.github/workflows/synthetic-monitoring.yml`.
2. Configurar la variable de repositorio `SYNTHETIC_MONITORING_ENABLED=true`.
   **Pendiente en este entorno** (requiere acceso a la configuración del repo en
   GitHub).
3. Verificar `PROD_URL`, `E2E_ADMIN_EMAIL` y `E2E_ADMIN_PASSWORD` configurados.
4. Ejecutar el workflow manualmente (`workflow_dispatch`) y verificar el cron
   programado. **Pendiente en este entorno** (no hay ejecución real de GitHub
   Actions).

## 3. Verificación local

- `node scripts/ci/synthetic-monitoring-probe.mjs` valida el workflow real:
  cron activo, frecuencia 4 runs/día ≈ 600 min/mes, gate
  `if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'`, reutilización de
  `--grep @smoke`, instalación de navegadores, artifact `if: failure()` y specs
  `@smoke` con fixtures aislados.
- `scripts/ci/synthetic-monitoring-activation.test.mjs` fija el estado de
  activación del workflow real (cron activo, cadencia 6 h, gate, sin Checkly).
- Pruebas existentes del probe: `scripts/ci/synthetic-monitoring-probe.test.mjs`.
