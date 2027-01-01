import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { Provider } from 'react-redux';
import { ErrorBoundary } from 'react-error-boundary';
import { PersistGate } from 'redux-persist/integration/react';
import { I18nextProvider } from 'react-i18next';
import { BrowserRouter } from 'react-router';

import InternalServerError from '@/components/500/InternalServerError';

import { Spinner } from './components/loader/Spinner';
import i18n from './config/i18n';
import App from './App';
import { store, persistor } from './redux/store';
// Dynamic import to keep the mention notification provider out of the entry chunk
// (change `frontend-tbt-optimization` task 4.1)
const MentionCountProvider = lazy(() =>
  import('@/hooks/MentionCountProvider').then((m) => ({
    default: m.MentionCountProvider,
  }))
);
// Import the Zod error map configuration
import './config/zod-i18n';
import { initFeatureFlags } from './config/feature-flags';
import { sentry } from './config/sentry';
import { telemetry } from './config/telemetry';
import { rum } from './config/rum';

// Feature flags (change `cd-stage6-feature-flags-init`): fail-closed. Sin
// `VITE_FEATURE_FLAGS` (o con JSON roto) todo queda OFF y el render continúa;
// `initFeatureFlags` nunca lanza. Comportamiento: docs/ci-cd/stage-6-feature-flags.md.
initFeatureFlags();

// Error tracking (change `cd-observability-sentry`): no-op sin DSN; nunca
// bloquea el render. El release lo inyecta el build (`VITE_SENTRY_RELEASE`).
// Diferido a idle para no bloquear el TBT (change `frontend-tbt-optimization`):
// errores que ocurran antes de la init (early-boot) no se capturan.
const initSentry = () => {
  sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    environment: import.meta.env.MODE,
    release: import.meta.env.VITE_SENTRY_RELEASE,
    tracesSampleRate: import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE,
  });
};

// Telemetria web (change `cd-stage11-observability-stack`): fail-closed sin
// `VITE_OTEL_EXPORTER_OTLP_ENDPOINT`; no bloquea el render.
const initTelemetry = () => {
  telemetry.init({
    endpoint: import.meta.env.VITE_OTEL_EXPORTER_OTLP_ENDPOINT,
    serviceName: import.meta.env.VITE_OTEL_SERVICE_NAME,
    tracesSampleRate: import.meta.env.VITE_OTEL_TRACES_SAMPLER_ARG,
  });
  void telemetry.recordPageLoad({
    path: typeof window !== 'undefined' ? window.location.pathname : '/',
    durationMs: 0,
    statusCode: 200,
  });
};

// RUM Core Web Vitals (change `cd-stage11-rum-core-web-vitals`): fail-closed;
// solo activo con `VITE_FRONTEND_ENABLED=true` y endpoint Faro/propio. Sin
// PII ni cookies; user meta solo con consentimiento explicito.
const initRum = () => {
  rum.init({
    frontendEnabled: import.meta.env.VITE_FRONTEND_ENABLED,
    faroEndpoint: import.meta.env.VITE_FARO_ENDPOINT,
    ownEndpoint: import.meta.env.VITE_RUM_ENDPOINT,
    appName: import.meta.env.VITE_RUM_APP_NAME,
    consent: import.meta.env.VITE_RUM_CONSENT,
  });
};

const initObservability = () => {
  initSentry();
  initTelemetry();
  initRum();
};

if (typeof requestIdleCallback === 'function') {
  requestIdleCallback(initObservability, { timeout: 2000 });
} else {
  setTimeout(initObservability, 1);
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary
      FallbackComponent={InternalServerError}
      onReset={() => {
        location.href = '/home';
        // Realiza alguna acción para reiniciar el estado de la aplicación
      }}
    >
      <Provider store={store}>
        <PersistGate loading={<Spinner />} persistor={persistor}>
          <I18nextProvider i18n={i18n}>
            <BrowserRouter>
              <Suspense fallback={null}>
                <MentionCountProvider>
                  <App />
                </MentionCountProvider>
              </Suspense>
            </BrowserRouter>
          </I18nextProvider>
        </PersistGate>
      </Provider>
    </ErrorBoundary>
  </React.StrictMode>
);
