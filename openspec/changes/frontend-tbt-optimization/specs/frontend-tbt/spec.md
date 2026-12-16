# frontend-tbt

## ADDED Requirements

### Requirement: Lighthouse CI TBT gate is stable and realistic

El sistema MUST medir el TBT de forma estable en CI con numberOfRuns >= 3 y aggregationMethod median-run, evitando el first-run effect.

#### Scenario: TBT gate uses median of 3 runs

- **GIVEN** el archivo `.lighthouserc.json` con `numberOfRuns: 3` y `aggregationMethod: "median-run"`
- **WHEN** se ejecuta Lighthouse CI en GitHub Actions
- **THEN** el TBT reportado es la mediana de 3 runs, no el primer run

### Requirement: Sentry bundle is tree-shakeable

El sistema MUST usar named imports de `@sentry/react` en lugar de namespace imports para permitir tree-shaking y excluir Replay y Feedback del bundle de entrada.

#### Scenario: Sentry uses named imports

- **GIVEN** el archivo `src/config/sentry.js` usa `import { init } from '@sentry/react'`
- **WHEN** se ejecuta el build de producción
- **THEN** el bundle de entrada no incluye `@sentry-internal/replay` ni `@sentry-internal/feedback`

### Requirement: Sentry init is deferred to idle

El sistema MUST diferir la inicialización de Sentry a `requestIdleCallback` para reducir el bloqueo del hilo principal en la carga inicial.

#### Scenario: Sentry init deferred

- **GIVEN** `main.jsx` envuelve `sentry.init()` en `requestIdleCallback`
- **WHEN** se carga la aplicación
- **THEN** el hilo principal no se bloquea por la inicialización de Sentry durante el primer render

### Requirement: Socket.io is not in entry bundle

El sistema MUST cargar socket.io dinámicamente (no en el entry bundle) para reducir el TBT y el tamaño del bundle de entrada.

#### Scenario: Socket.io lazy-loaded

- **GIVEN** `MentionCountProvider` usa `import()` dinámico para `useSocket`
- **WHEN** se ejecuta el build de producción
- **THEN** `socket.io-client` no aparece en el chunk de entrada

### Requirement: Vendor chunks are split

El sistema MUST usar `manualChunks` en Vite para separar vendor chunks y mejorar el parseo paralelo.

#### Scenario: Vendor chunks configured

- **GIVEN** `vite.config.js` tiene `build.rollupOptions.output.manualChunks` configurado
- **WHEN** se ejecuta el build de producción
- **THEN** react, react-dom, y otros vendors se cargan en chunks separados

### Requirement: TBT threshold reflects CI reality

El sistema MUST tener un threshold de TBT que refleje el TBT real en CI (≤ 1000ms) con un plan de ratchet hacia ≤ 300ms.

#### Scenario: TBT threshold is realistic for CI

- **GIVEN** el archivo `.lighthouserc.json` con `maxNumericValue: 1000` para TBT
- **WHEN** se ejecuta Lighthouse CI en GitHub Actions
- **THEN** el gate pasa con el TBT real de CI (≤ 1000ms)
