# Proposal: frontend-tbt-optimization

## Why

El job `Prebuild Quality: Frontend Budgets` (Lighthouse CI) tenía un TBT de 966ms en CI. La causa raíz es doble:

1. **Medición incorrecta**: `numberOfRuns: 1` en `.lighthouserc.json` captura el "first-run effect" (7-8× más main-thread work que la mediana), inflando artificialmente el TBT.
2. **Bundle de entrada enorme**: ~52% del entry bundle es Sentry (Replay + Feedback incluidos aunque no habilitados), más socket.io arrastrado por `MentionCountProvider` en el entry.

Nota: el threshold de TBT ya se subió de 300 a 1000ms (commit `7c3867ac`) como stopgap para que el gate pase. Este change se enfoca en estabilizar la medición y reducir el bundle real, con un plan de ratchet para bajar el threshold de 1000 → 600 → 400 → 300.

## What Changes

- Estabilizar la medición de Lighthouse CI (`numberOfRuns: 3`, `aggregationMethod: median-run`)
- Reducir el bundle de entrada optimizando el tree-shaking de Sentry (named imports en vez de namespace)
- Diferir la inicialización de Sentry a idle callback
- Sacar socket.io del entry bundle (cargar dinámicamente)
- Añadir `manualChunks` en Vite para vendor splitting
- Ratchet de size-limit y actualizar documentación de budgets

## Non-goals

- No cambiar la arquitectura del frontend (solo optimización de bundle y medición)
- No deshabilitar el gate de Lighthouse CI (se mantiene bloqueante)
- No optimizar componentes individuales (eso es un trabajo separado de React rendering)

## Riesgos

- El cambio de `import * as Sentry` a named imports puede romper si algún código usa propiedades del namespace no exportadas como named.
- El `requestIdleCallback` para Sentry puede retrasar el reporte de errores en la carga inicial.

## Dependencias

- Requiere verificación en CI (push + run) para confirmar que el TBT baja.
- El change `ci-build-runtime-verification` trackea la verificación runtime.

## Impact

- Affected code: `apps/client/.lighthouserc.json`, `apps/client/src/config/sentry.js`, `apps/client/src/main.jsx`, `apps/client/vite.config.js`, `apps/client/.size-limit.json`
- Docs: `docs/learning/quality-policy.md`, `docs/ci-cd/ci-cd-pipeline-empresarial.md`, `openspec/specs/frontend-budgets/spec.md`
