# Tasks: frontend-tbt-optimization

## 1. Estabilizar medición de Lighthouse CI

- [ ] 1.1 Cambiar `numberOfRuns` de 1 a 3 en `.lighthouserc.json`
- [ ] 1.2 Agregar `aggregationMethod: "median-run"` en las assertions
- [ ] 1.3 Agregar `chromeFlags: ['--no-sandbox', '--disable-dev-shm-usage']` en collect.settings
- [ ] 1.4 Verificar que el TBT reportado es la mediana de 3 runs (no el primer run)

## 2. Optimizar tree-shaking de Sentry

- [ ] 2.1 Cambiar `import * as Sentry from '@sentry/react'` a named import en `src/config/sentry.js`
- [ ] 2.2 Actualizar `createSentryClient` para recibir el SDK por referencia, no por namespace
- [ ] 2.3 Verificar que `@sentry-internal/replay` y `@sentry-internal/feedback` no aparecen en el bundle de entrada (usar `ANALYZE=true npm run build`)
- [ ] 2.4 Ejecutar tests de sentry para confirmar que no se rompió nada

## 3. Diferir inicialización de Sentry

- [ ] 3.1 Envolver `sentry.init()` en `requestIdleCallback` en `main.jsx`
- [ ] 3.2 Agregar fallback con `setTimeout` si `requestIdleCallback` no está disponible
- [ ] 3.3 Verificar que el error tracking sigue funcionando (tests de sentry)

## 4. Sacar socket.io del entry bundle

- [ ] 4.1 Montar `MentionCountProvider` solo en rutas autenticadas (no en el entry)
- [ ] 4.2 O alternativamente: usar `import()` dinámico para `useSocket` dentro del provider
- [ ] 4.3 Verificar que `socket.io-client` no aparece en el chunk de entrada (usar `ANALYZE=true npm run build`)

## 5. Vendor chunks en Vite

- [ ] 5.1 Agregar `build.rollupOptions.output.manualChunks` en `vite.config.js`
- [ ] 5.2 Separar react, react-dom, redux, sentry en chunks separados
- [ ] 5.3 Verificar que el build genera chunks separados para vendors

## 6. Ratchet de size-limit

- [ ] 6.1 Actualizar `.size-limit.json`: entry 400 → 250 kB, total 850 → 700 kB
- [ ] 6.2 Ejecutar `npm run size` para verificar que los budgets se cumplen
- [ ] 6.3 Actualizar docs (`quality-policy.md`, `ci-cd-pipeline-empresarial.md`, `frontend-budgets/spec.md`) con los valores reales

## 7. Verificación

- [ ] 7.1 Ejecutar `npm run lighthouse` local ×3 y verificar TBT ≤ 300ms (mediana)
- [ ] 7.2 Ejecutar `ANALYZE=true npm run build` y verificar que el bundle de entrada se redujo
- [ ] 7.3 Ejecutar `npm run test` en apps/client para confirmar que no se rompió nada
- [ ] 7.4 Run `openspec validate frontend-tbt-optimization` y verificar que pasa
- [ ] 7.5 Push y verificar en CI que el TBT baja de 966ms a ≤ 400ms
