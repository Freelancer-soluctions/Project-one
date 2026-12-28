// ============================================================================
// rum.js — Real User Monitoring (Core Web Vitals) del cliente web
// (Stage 11, change `cd-stage11-rum-core-web-vitals`).
// ============================================================================
// Contrato:
//   1. Fail-closed: RUM se activa solo si `VITE_FRONTEND_ENABLED === 'true'` y
//      hay un endpoint valido. Sin frontend o sin endpoint = no-op (skip).
//   2. `web-vitals` library: onCLS, onINP, onLCP, onFCP y onTTFB (ADR-001).
//   3. Endpoint: Grafana Faro (`VITE_FARO_ENDPOINT`) por defecto; endpoint
//      propio (`VITE_RUM_ENDPOINT`) como fallback. La URL de Faro recibe
//      `/collect` si no lo incluye.
//   4. Privacidad: sin PII y sin cookies (fetch con `credentials: 'omit'`);
//      user meta solo con consentimiento explicito (`VITE_RUM_CONSENT=true`) y
//      solo claves permitidas. Un fallo de export se loguea y nunca bloquea.
// ============================================================================

import { onCLS, onFCP, onINP, onLCP, onTTFB } from 'web-vitals';

export const RUM_FRONTEND_ENABLED_ENV = 'VITE_FRONTEND_ENABLED';
export const RUM_FARO_ENDPOINT_ENV = 'VITE_FARO_ENDPOINT';
export const RUM_OWN_ENDPOINT_ENV = 'VITE_RUM_ENDPOINT';
export const RUM_APP_NAME_ENV = 'VITE_RUM_APP_NAME';
export const RUM_CONSENT_ENV = 'VITE_RUM_CONSENT';
export const DEFAULT_APP_NAME = 'project-one-web';
export const DEFAULT_APP_VERSION = '1.0.0';
export const MODE_FARO = 'faro';
export const MODE_OWN_ENDPOINT = 'own-endpoint';
export const FARO_COLLECT_PATH = '/collect';
export const RUM_METRICS = ['CLS', 'LCP', 'INP', 'FCP', 'TTFB'];
export const ALLOWED_USER_META_KEYS = ['role', 'plan', 'segment'];
export const FORBIDDEN_USER_META_PATTERN =
  /email|e-mail|password|token|cookie|session|secret|phone|address|name|userId|user_id|ip/i;
export const RATINGS = ['good', 'needs-improvement', 'poor'];

const DISABLED_CONFIG = Object.freeze({
  enabled: false,
  skipped: false,
  reason: 'disabled',
  mode: null,
  endpoint: '',
  appName: DEFAULT_APP_NAME,
  consent: false,
  noPII: true,
  noCookies: true,
});

function isTrue(raw) {
  if (raw === true) return true;
  if (typeof raw !== 'string') return false;
  return raw.trim().toLowerCase() === 'true';
}

/**
 * Normaliza una URL http(s) valida sin credenciales, query ni hash.
 *
 * @param {unknown} raw
 * @returns {string | null}
 */
export function normalizeEndpoint(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    if (url.search || url.hash) return null;
    if (url.pathname.length > 1 && url.pathname.endsWith('/')) {
      url.pathname = url.pathname.replace(/\/+$/, '');
    }
    return url.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}

/**
 * URL de colector Faro; agrega `/collect` cuando el endpoint no lo incluye.
 *
 * @param {string} endpoint
 * @returns {string}
 */
// Preserves custom paths and appends /collect only when not already present.
export function buildFaroCollectorUrl(endpoint) {
  try {
    const url = new URL(endpoint);
    const basePath = url.pathname.replace(/\/+$/, '');
    url.pathname = basePath.endsWith(FARO_COLLECT_PATH)
      ? basePath
      : `${basePath}${FARO_COLLECT_PATH}`;
    return url.toString().replace(/\/$/, '');
  } catch {
    return endpoint;
  }
}

/**
 * Deja solo el path (sin query string ni hash).
 *
 * @param {unknown} value
 * @returns {string}
 */
export function sanitizePath(value) {
  if (typeof value !== 'string' || value.trim() === '') return '/';
  const raw = value.split('?')[0]?.split('#')[0] ?? '/';
  if (raw.startsWith('/')) return raw;
  try {
    return new URL(raw, 'http://localhost').pathname;
  } catch {
    return '/';
  }
}

/**
 * Configuracion parseada desde env publico de Vite (fail-closed).
 *
 * @param {Record<string, string | boolean | undefined>} [env]
 */
export function parseRumConfig(env = {}) {
  const appName =
    typeof env[RUM_APP_NAME_ENV] === 'string' &&
    env[RUM_APP_NAME_ENV].trim() !== ''
      ? env[RUM_APP_NAME_ENV].trim()
      : DEFAULT_APP_NAME;
  const consent = isTrue(env[RUM_CONSENT_ENV]);
  const frontendEnabled = isTrue(env[RUM_FRONTEND_ENABLED_ENV]);
  const faroEndpoint = normalizeEndpoint(env[RUM_FARO_ENDPOINT_ENV]);
  const ownEndpoint = normalizeEndpoint(env[RUM_OWN_ENDPOINT_ENV]);

  if (!frontendEnabled) {
    return {
      ...DISABLED_CONFIG,
      skipped: true,
      reason: 'frontend-disabled',
      appName,
      consent,
    };
  }
  if (faroEndpoint) {
    return {
      enabled: true,
      skipped: false,
      reason: 'enabled',
      mode: MODE_FARO,
      endpoint: buildFaroCollectorUrl(faroEndpoint),
      appName,
      consent,
      noPII: true,
      noCookies: true,
    };
  }
  if (ownEndpoint) {
    return {
      enabled: true,
      skipped: false,
      reason: 'enabled',
      mode: MODE_OWN_ENDPOINT,
      endpoint: ownEndpoint,
      appName,
      consent,
      noPII: true,
      noCookies: true,
    };
  }
  return {
    ...DISABLED_CONFIG,
    skipped: false,
    reason: 'missing-endpoint',
    appName,
    consent,
  };
}

/**
 * Sanitiza una metrica de web-vitals; null si no es valida.
 *
 * @param {{ name?: unknown, value?: unknown, rating?: unknown, navigationType?: unknown }} metric
 */
export function sanitizeMetric(metric) {
  if (!metric || typeof metric !== 'object') return null;
  if (!RUM_METRICS.includes(metric.name)) return null;
  if (!Number.isFinite(metric.value) || metric.value < 0) return null;
  const rating = RATINGS.includes(metric.rating) ? metric.rating : 'unknown';
  const navigationType =
    typeof metric.navigationType === 'string' &&
    /^[a-z-]{1,32}$/i.test(metric.navigationType)
      ? metric.navigationType
      : 'unknown';
  return {
    name: metric.name,
    value: metric.value,
    rating,
    navigationType,
  };
}

/**
 * Filtra user meta: solo claves permitidas y sin PII. Vacio sin consentimiento.
 *
 * @param {unknown} meta
 * @param {boolean} consent
 * @returns {Record<string, string | number | boolean>}
 */
export function sanitizeUserMeta(meta, consent) {
  if (
    consent !== true ||
    !meta ||
    typeof meta !== 'object' ||
    Array.isArray(meta)
  ) {
    return {};
  }
  const safe = {};
  for (const key of ALLOWED_USER_META_KEYS) {
    const value = meta[key];
    if (FORBIDDEN_USER_META_PATTERN.test(key)) continue;
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      safe[key] = value;
    }
  }
  return safe;
}

/**
 * Construye el payload de transporte (Faro o endpoint propio) sin PII.
 *
 * @param {{
 *   config: ReturnType<typeof parseRumConfig>,
 *   metric: { name: string, value: number, rating: string, navigationType: string },
 *   path?: string,
 *   timestamp?: number,
 *   userMeta?: unknown,
 * }} input
 */
export function buildRumPayload(input) {
  const { config, metric } = input;
  const timestamp = Number.isFinite(input.timestamp)
    ? input.timestamp
    : Date.now();
  const path = sanitizePath(input.path);
  const meta = sanitizeUserMeta(input.userMeta, config?.consent === true);
  if (config?.mode === MODE_FARO) {
    /** @type {Record<string, unknown>} */
    const faroMeta = {
      app: { name: config.appName, version: DEFAULT_APP_VERSION },
      page: { url: path },
    };
    if (Object.keys(meta).length > 0) {
      faroMeta.user = { attributes: meta };
    }
    return {
      meta: faroMeta,
      measurements: [
        { type: 'web-vitals', values: { [metric.name]: metric.value } },
      ],
      events: [
        {
          name: 'web-vitals',
          domain: 'browser',
          timestamp,
          attributes: {
            metric: metric.name,
            value: metric.value,
            rating: metric.rating,
            navigationType: metric.navigationType,
            path,
          },
        },
      ],
    };
  }
  return {
    metric: metric.name,
    value: metric.value,
    rating: metric.rating,
    navigationType: metric.navigationType,
    path,
    timestamp,
    ...(Object.keys(meta).length > 0 ? { userMeta: meta } : {}),
  };
}

/**
 * Crea un cliente RUM aislado; dependencias inyectables para tests.
 *
 * @param {{
 *   webVitalsImpl?: Record<string, Function>,
 *   fetchImpl?: (url: string, init?: Record<string, unknown>) => Promise<unknown>,
 *   logger?: Pick<Console, 'info' | 'warn'>,
 *   now?: () => Date,
 *   location?: { pathname?: string },
 * }} [options]
 */
function resolveInitEnv(initOptions) {
  if (initOptions.env) return initOptions.env;
  return {
    [RUM_FRONTEND_ENABLED_ENV]:
      initOptions.frontendEnabled ?? initOptions[RUM_FRONTEND_ENABLED_ENV],
    [RUM_FARO_ENDPOINT_ENV]:
      initOptions.faroEndpoint ?? initOptions[RUM_FARO_ENDPOINT_ENV],
    [RUM_OWN_ENDPOINT_ENV]:
      initOptions.ownEndpoint ?? initOptions[RUM_OWN_ENDPOINT_ENV],
    [RUM_APP_NAME_ENV]: initOptions.appName ?? initOptions[RUM_APP_NAME_ENV],
    [RUM_CONSENT_ENV]: initOptions.consent ?? initOptions[RUM_CONSENT_ENV],
  };
}

async function sendRumExport(state, deps, payload) {
  if (!state.current.enabled) return false;
  try {
    await deps.fetchImpl(state.current.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      credentials: 'omit',
      keepalive: true,
    });
    return true;
  } catch (error) {
    deps.logger.warn(
      `RUM export failed; continuing: ${error instanceof Error ? error.message : String(error)}`
    );
    return false;
  }
}

async function recordRumMetric(state, deps, metric) {
  if (!state.current.enabled) return false;
  try {
    const sanitized = sanitizeMetric(metric);
    if (!sanitized) {
      deps.logger.warn('RUM metric ignored: invalid name or value');
      return false;
    }
    const payload = buildRumPayload({
      config: state.current,
      metric: sanitized,
      path: deps.location?.pathname,
      timestamp: deps.now().getTime(),
      userMeta: state.userMetaRaw,
    });
    return await sendRumExport(state, deps, payload);
  } catch (error) {
    deps.logger.warn(
      `RUM metric recording failed; continuing: ${error instanceof Error ? error.message : String(error)}`
    );
    return false;
  }
}

function registerWebVitals(webVitalsImpl, recordMetric) {
  const handlers = [
    webVitalsImpl.onCLS,
    webVitalsImpl.onINP,
    webVitalsImpl.onLCP,
    webVitalsImpl.onFCP,
    webVitalsImpl.onTTFB,
  ];
  for (const fn of handlers) {
    if (typeof fn === 'function') {
      fn((metric) => {
        void recordMetric(metric);
      });
    }
  }
}

function initRumClient(state, deps, recordMetric, initOptions) {
  try {
    const parsed = parseRumConfig(resolveInitEnv(initOptions));
    state.current = parsed;
    state.userMetaRaw = null;
    if (!parsed.enabled) {
      deps.logger.info(
        parsed.skipped
          ? `RUM skipped: ${RUM_FRONTEND_ENABLED_ENV} is not true`
          : `RUM disabled: ${parsed.reason} (no-op)`
      );
      return {
        enabled: false,
        skipped: parsed.skipped,
        reason: parsed.reason,
      };
    }
    registerWebVitals(deps.webVitalsImpl, recordMetric);
    deps.logger.info(
      `RUM enabled: mode=${parsed.mode} endpoint=${parsed.endpoint}`
    );
    return {
      enabled: true,
      skipped: false,
      reason: 'enabled',
      mode: parsed.mode,
    };
  } catch (error) {
    state.current = { ...DISABLED_CONFIG, reason: 'init-failed' };
    deps.logger.warn(
      `RUM init failed; continuing without RUM: ${error instanceof Error ? error.message : String(error)}`
    );
    return { enabled: false, skipped: false, reason: 'init-failed' };
  }
}

function setRumUserMeta(state, logger, meta) {
  if (!state.current.enabled) {
    return { accepted: false, reason: 'disabled' };
  }
  if (state.current.consent !== true) {
    logger.warn('RUM user meta rejected: explicit consent is required');
    return { accepted: false, reason: 'consent-required' };
  }
  const safe = sanitizeUserMeta(meta, true);
  state.userMetaRaw = Object.keys(safe).length > 0 ? safe : null;
  return {
    accepted: Boolean(state.userMetaRaw),
    fields: Object.keys(safe),
    reason: state.userMetaRaw ? 'accepted' : 'no-allowed-fields',
  };
}

/**
 * Crea un cliente RUM aislado; dependencias inyectables para tests.
 *
 * @param {{
 *   webVitalsImpl?: Record<string, Function>,
 *   fetchImpl?: (url: string, init?: Record<string, unknown>) => Promise<unknown>,
 *   logger?: Pick<Console, 'info' | 'warn'>,
 *   now?: () => Date,
 *   location?: { pathname?: string },
 * }} [options]
 */
export function createRumClient(options = {}) {
  const deps = {
    webVitalsImpl: options.webVitalsImpl ?? {
      onCLS,
      onINP,
      onLCP,
      onFCP,
      onTTFB,
    },
    fetchImpl: options.fetchImpl ?? ((url, init) => fetch(url, init)),
    logger: options.logger ?? console,
    now: options.now ?? (() => new Date()),
    location:
      options.location ??
      (typeof window !== 'undefined' ? window.location : { pathname: '/' }),
  };
  const state = { current: { ...DISABLED_CONFIG }, userMetaRaw: null };
  const recordMetric = (metric) => recordRumMetric(state, deps, metric);
  return {
    /**
     * @param {{
     *   env?: Record<string, string | boolean | undefined>,
     *   frontendEnabled?: string | boolean | null,
     *   faroEndpoint?: string | null,
     *   ownEndpoint?: string | null,
     *   appName?: string | null,
     *   consent?: string | boolean | null,
     * }} [initOptions]
     */
    init(initOptions = {}) {
      return initRumClient(state, deps, recordMetric, initOptions);
    },
    isEnabled() {
      return state.current.enabled;
    },
    config() {
      return { ...state.current };
    },
    recordMetric,
    /**
     * User meta solo si hay consentimiento explicito; filtra claves no permitidas.
     *
     * @param {Record<string, unknown>} meta
     */
    setUserMeta(meta) {
      return setRumUserMeta(state, deps.logger, meta);
    },
  };
}

/** Singleton del bundle; `main.jsx` lo inicializa diferido a idle. */
export const rum = createRumClient();

/**
 * Inicializa desde el env publico de Vite.
 *
 * @param {Record<string, string | boolean | undefined>} [env]
 * @param {ReturnType<typeof createRumClient>} [client]
 */
export function initRumFromEnv(env = {}, client = rum) {
  return client.init({ env });
}
