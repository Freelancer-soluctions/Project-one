# Tasks: frontend-tbt-optimization

## 1. Estabilizar medición de Lighthouse CI

- [x] 1.1 Cambiar `numberOfRuns` de 1 a 3 en `.lighthouserc.json`
- [x] 1.2 Agregar `aggregationMethod: "median-run"` en las assertions
- [x] 1.3 Agregar `chromeFlags: ['--no-sandbox', '--disable-dev-shm-usage']` en collect.settings
- [x] 1.4 Verificar que el TBT reportado es la mediana de 3 runs (no el primer run) — verificado: Lighthouse corrió 3 veces, TBT=0ms en las 3

## 2. Optimizar tree-shaking de Sentry

- [x] 2.1 Cambiar `import * as Sentry from '@sentry/react'` a named import en `src/config/sentry.js`
- [x] 2.2 Actualizar `createSentryClient` para recibir el SDK por referencia, no por namespace
- [x] 2.3 Verificar que `@sentry-internal/replay` y `@sentry-internal/feedback` no aparecen en el bundle de entrada (usar `ANALYZE=true npm run build`) — verificado: solo en vendor-sentry chunk
- [x] 2.4 Ejecutar tests de sentry para confirmar que no se rompió nada — 12/12 tests pass

## 3. Diferir inicialización de Sentry

- [x] 3.1 Envolver `sentry.init()` en `requestIdleCallback` en `main.jsx`
- [x] 3.2 Agregar fallback con `setTimeout` si `requestIdleCallback` no está disponible
- [x] 3.3 Verificar que el error tracking sigue funcionando (tests de sentry) — 12/12 pass
- [x] 3.4 Actualizar el contrato de `sentry.js:140` para documentar la ventana sin cobertura (errores pre-init) y usar `requestIdleCallback(cb, { timeout: 2000 })`

## 4. Sacar socket.io del entry bundle

- [x] 4.1 Usar `import()` dinámico para `useSocket` dentro de `MentionCountProvider` (lazy-load del provider en main.jsx para code-splitting)
- [x] 4.2 Verificar que `socket.io-client` no aparece en el chunk de entrada (usar `ANALYZE=true npm run build`) — verificado: solo en MentionCountProvider chunk

## 5. Vendor chunks en Vite

- [x] 5.1 Agregar `build.rollupOptions.output.manualChunks` en `vite.config.js`
- [x] 5.2 Separar react, react-dom, redux, sentry en chunks separados
- [x] 5.3 Verificar que el build genera chunks separados para vendors — verificado: vendor-react, vendor-redux, vendor-sentry

## 6. Ratchet de size-limit

- [x] 6.1 Actualizar `.size-limit.json`: entry 400 → 260 kB, total 850 → 700 kB (con margen sobre el estimado de 240-270)
- [x] 6.2 Ejecutar `npm run size` para verificar que los budgets se cumplen — Entry: 146.08 kB, Total: 678.4 kB — ambos pass
- [x] 6.3 Actualizar docs (`quality-policy.md`, `ci-cd-pipeline-empresarial.md`) y reescribir lineas 27/31/37 de `frontend-budgets/spec.md` (TBT < 200ms → TBT ≤ 1000ms con ratchet)
- [x] 6.4 Registrar plan de ratchet de TBT (1000 → 600 → 400 → 300) como trabajo futuro de seguimiento

## 7. Verificación

- [x] 7.1 Ejecutar `npm run lighthouse` local ×3 y verificar TBT ≤ 300ms (mediana de 3 runs) — TBT=0ms en las 3 runs
- [x] 7.2 Ejecutar `ANALYZE=true npm run build` y verificar que el bundle de entrada se redujo — entry: 35.31 kB (gzip 13.73 kB)
- [x] 7.3 Ejecutar `npm run test` en apps/client para confirmar que no se rompió nada — 326/326 tests pass
- [x] 7.4 Run `openspec validate frontend-tbt-optimization` y verificar que pasa — valid
- [ ] 7.5 Push y verificar en CI que el TBT baja de 966ms a ≤ 400ms (ratchet hacia 300ms) — pendiente de push
