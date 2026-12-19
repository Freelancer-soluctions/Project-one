// ============================================================================
// sentry.js — error tracking del cliente, fail-closed
// (change `cd-observability-sentry`)
// ============================================================================
// Contrato:
//   1. Sin `VITE_SENTRY_DSN` no hay init ni red: la app renderiza igual.
//   2. Un init que lanza se loguea y la app sigue (Sentry nunca bloquea el
//      render).
//   3. `beforeSend` recorta PII: método/path/status únicamente; fuera headers,
//      cookies, query string, body y usuario.
//   5. `init` se difiere a `requestIdleCallback` (con fallback `setTimeout`) en
//      `main.jsx` para no bloquear el TBT. Los errores que ocurran antes de la
//      init (early-boot) NO se capturan — ventana sin cobertura documentada.
//      `requestIdleCallback(cb, { timeout: 2000 })` garantiza que la init se
//      ejecute antes de 2 s aunque el main thread esté ocupado.

import { init as sentryInit } from '@sentry/react';

export const DEFAULT_TRACES_SAMPLE_RATE = 0.1;

/**
 * Normaliza el sampling a [0, 1]; ausente/inválido/fuera de rango => 0.1.
 *
 * @param {string | number | null | undefined} raw
 * @returns {number}
 */
export function parseSampleRate(raw) {
  if (typeof raw === 'string' && raw.trim() === '') {
    return DEFAULT_TRACES_SAMPLE_RATE;
  }
  const value = typeof raw === 'string' ? Number(raw.trim()) : raw;
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 1
  ) {
    return DEFAULT_TRACES_SAMPLE_RATE;
  }
  return value;
}

/**
 * Reduce una URL a su path (sin query string) para no filtrar parámetros.
 *
 * @param {string | undefined} url
 * @returns {string}
 */
export function requestPath(url) {
  if (!url) return '';
  try {
    return new URL(url, 'http://localhost').pathname;
  } catch {
    return url.split('?')[0];
  }
}

/**
 * `beforeSend`: deja método/path del request y elimina headers, cookies,
 * query string, body y usuario. Puro: no muta el evento original.
 *
 * @param {Record<string, unknown>} event
 * @returns {Record<string, unknown>}
 */
export function scrubEvent(event) {
  const scrubbed = { ...event };
  const request = event.request;
  if (request && typeof request === 'object') {
    const { method } = /** @type {{ method?: string }} */ (request);
    /** @type {{ method?: string, url: string }} */
    const requestData = {
      url: requestPath(/** @type {{ url?: string }} */ (request).url),
    };
    if (method) requestData.method = method;
    scrubbed.request = requestData;
  }
  delete scrubbed.user;
  if (Array.isArray(scrubbed.breadcrumbs)) {
    scrubbed.breadcrumbs = scrubbed.breadcrumbs.map((b) => {
      const data =
        b && typeof b.data === 'object' && b.data ? { ...b.data } : b?.data;
      if (data && typeof data === 'object' && 'url' in data) {
        data.url = requestPath(String(data.url));
      }
      return { ...b, data };
    });
  }
  return scrubbed;
}

/**
 * Crea un cliente Sentry aislado; `sdk` es inyectable para tests.
 *
 * @param {{ sdk?: { init: (options: Record<string, unknown>) => void }, logger?: Pick<Console, 'info' | 'warn'> }} [options]
 */
export function createSentryClient(options = {}) {
  const sdk = options.sdk ?? { init: sentryInit };
  const logger = options.logger ?? console;
  let enabled = false;

  return {
    /**
     * @param {{ dsn?: string | null, environment?: string, release?: string, tracesSampleRate?: string | number | null }} [initOptions]
     */
    init(initOptions = {}) {
      if (!initOptions.dsn) {
        logger.info('Sentry disabled: VITE_SENTRY_DSN is not set (no-op)');
        enabled = false;
        return { enabled: false, reason: 'missing-dsn' };
      }
      try {
        /** @type {Record<string, unknown>} */
        const sdkOptions = {
          dsn: initOptions.dsn,
          tracesSampleRate: parseSampleRate(initOptions.tracesSampleRate),
          beforeSend: scrubEvent,
        };
        if (initOptions.environment)
          sdkOptions.environment = initOptions.environment;
        if (initOptions.release) sdkOptions.release = initOptions.release;
        sdk.init(sdkOptions);
        enabled = true;
        logger.info(
          `Sentry enabled: environment=${initOptions.environment ?? 'unknown'} release=${initOptions.release ?? 'unknown'}`
        );
        return { enabled: true };
      } catch (error) {
        enabled = false;
        logger.warn(
          `Sentry init failed; continuing without error tracking: ${error instanceof Error ? error.message : String(error)}`
        );
        return { enabled: false, reason: 'init-failed' };
      }
    },

    isEnabled() {
      return enabled;
    },
  };
}

/** Singleton del bundle; `main.jsx` lo inicializa antes del render. */
export const sentry = createSentryClient();
