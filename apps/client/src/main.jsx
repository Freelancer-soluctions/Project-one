import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { store, persistor } from './redux/store';
import { Provider } from 'react-redux';
import App from './App';
import InternalServerError from '@/components/500/InternalServerError';
import { ErrorBoundary } from 'react-error-boundary';
import i18n from './config/i18n';
import { PersistGate } from 'redux-persist/integration/react';
import { I18nextProvider } from 'react-i18next';
import { Spinner } from './components/loader/Spinner';
import { BrowserRouter } from 'react-router';
import { MentionCountProvider } from '@/hooks';
// Import the Zod error map configuration
import './config/zod-i18n';
import { initFeatureFlags } from './config/feature-flags';
import { sentry } from './config/sentry';

// Feature flags (change `cd-stage6-feature-flags-init`): fail-closed. Sin
// `VITE_FEATURE_FLAGS` (o con JSON roto) todo queda OFF y el render continúa;
// `initFeatureFlags` nunca lanza. Comportamiento: docs/ci-cd/stage-6-feature-flags.md.
initFeatureFlags();

// Error tracking (change `cd-observability-sentry`): no-op sin DSN; nunca
// bloquea el render. El release lo inyecta el build (`VITE_SENTRY_RELEASE`).
sentry.init({
  dsn: import.meta.env.VITE_SENTRY_DSN,
  environment: import.meta.env.MODE,
  release: import.meta.env.VITE_SENTRY_RELEASE,
  tracesSampleRate: import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE,
});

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
              <MentionCountProvider>
                <App />
              </MentionCountProvider>
            </BrowserRouter>
          </I18nextProvider>
        </PersistGate>
      </Provider>
    </ErrorBoundary>
  </React.StrictMode>
);
