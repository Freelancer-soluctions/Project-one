# Design: frontend-tbt-optimization

## Context

El TBT (Total Blocking Time) en CI es 966ms, causado por:

1. `numberOfRuns: 1` (first-run effect)
2. Bundle de entrada de ~1MB (52% Sentry con Replay+Feedback no habilitados)
3. socket.io en el entry bundle
4. Bootstrap síncrono antes del primer render

## Decisiones

### D1: Medición estable

- `numberOfRuns: 3` con `aggregationMethod: "median-run"` para eliminar el first-run effect
- Threshold inicial: 1000ms (stopgap ya aplicado en commit 7c3867ac)
- Ratchet: 1000 → 600 → 400 → 300 (bajar 10% cada vez que pase)
- El ratchet es trabajo futuro de seguimiento, no parte de este change

### D2: Tree-shaking de Sentry

- Cambiar `import * as Sentry` a named imports
- El SDK se pasa por referencia, no por namespace
- Replay y Feedback se excluyen del bundle

### D3: Diferimiento de Sentry

- `requestIdleCallback` para `sentry.init()` — respeta fail-closed
- El error tracking sigue funcionando, solo se retrasa

### D4: Socket.io lazy loading

- `MentionCountProvider` solo se monta en rutas autenticadas
- `useSocket` se carga con `import()` dinámico

### D5: Vendor chunks

- `manualChunks` en Vite para separar react, react-dom, redux, sentry
- Mejora parseo paralelo y caching (NO reduce TBT directamente; el TBT se reduce por D2 y D1)
- Debe asignar react+react-dom+scheduler al MISMO chunk para evitar fragmentacion

## Impacto esperado

| Métrica      | Antes       | Después (estimado) |
| ------------ | ----------- | ------------------ |
| TBT en CI    | 966ms       | ~300-400ms         |
| Bundle entry | 346 kB gzip | ~240-270 kB gzip   |
| TBT en local | < 300ms     | < 200ms            |

## Riesgos

- El cambio de `import * as Sentry` a named imports puede romper si algún código usa propiedades del namespace no exportadas como named.
- El `requestIdleCallback` para Sentry puede retrasar el reporte de errores en la carga inicial. Mitigación: usar `setTimeout` como fallback si `requestIdleCallback` no está disponible.
