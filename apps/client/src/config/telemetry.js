// ============================================================================
// telemetry.js — instrumentación OpenTelemetry fail-closed del cliente web
// (change `cd-stage11-observability-stack`, ADR-003).
// ============================================================================
// Contrato:
//   1. Sin `VITE_OTEL_EXPORTER_OTLP_ENDPOINT` no hay init ni red: la app
//      renderiza igual (fail-closed).
//   2. Un export fallido se loguea como warning y nunca bloquea ni lanza.
//   3. Exporta OTLP/HTTP JSON (`/v1/metrics`, `/v1/traces`) con `sendBeacon`
//      si existe (fallback `fetch`). Sin PII: solo path sin query string,
//      status y duración; sin cookies ni headers de sesión.
// ============================================================================

export const OTEL_ENDPOINT_ENV = 'VITE_OTEL_EXPORTER_OTLP_ENDPOINT';
export const OTEL_SERVICE_NAME_ENV = 'VITE_OTEL_SERVICE_NAME';
export const OTEL_TRACES_SAMPLE_RATE_ENV = 'VITE_OTEL_TRACES_SAMPLER_ARG';
export const DEFAULT_SERVICE_NAME = 'project-one-client';
export const DEFAULT_TRACES_SAMPLE_RATE = 0.1;

const DISABLED_CONFIG = Object.freeze({
  enabled: false,
  endpoint: '',
  serviceName: DEFAULT_SERVICE_NAME,
  tracesSampleRate: DEFAULT_TRACES_SAMPLE_RATE,
});

/**
 * Normaliza el sampling a [0, 1]; ausente/inválido => 0.1.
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
 * URL http(s) válida sin credenciales ni query; null si es inválida.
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
    return url.toString().replace(/\/$/, '');
  } catch {
    return null;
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
 * Configuración parseada desde env público (fail-closed).
 *
 * @param {Record<string, string | undefined>} [env]
 */
export function parseTelemetryConfig(env = {}) {
  const endpoint = normalizeEndpoint(env[OTEL_ENDPOINT_ENV]);
  const serviceName =
    typeof env[OTEL_SERVICE_NAME_ENV] === 'string' &&
    env[OTEL_SERVICE_NAME_ENV].trim() !== ''
      ? env[OTEL_SERVICE_NAME_ENV].trim()
      : DEFAULT_SERVICE_NAME;
  const tracesSampleRate = parseSampleRate(env[OTEL_TRACES_SAMPLE_RATE_ENV]);
  if (!endpoint) {
    return { ...DISABLED_CONFIG, serviceName, tracesSampleRate };
  }
  return {
    enabled: true,
    endpoint,
    serviceName,
    tracesSampleRate,
  };
}

function randomHex(bytes) {
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.getRandomValues === 'function'
  ) {
    const array = new Uint8Array(bytes);
    globalThis.crypto.getRandomValues(array);
    return Array.from(array, (byte) => byte.toString(16).padStart(2, '0')).join(
      ''
    );
  }
  let hex = '';
  for (let i = 0; i < bytes * 2; i += 1) {
    hex += Math.floor(Math.random() * 16).toString(16);
  }
  return hex;
}

function attrValue(value) {
  if (typeof value === 'boolean') return { boolValue: value };
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Number.isInteger(value)
      ? { intValue: String(value) }
      : { doubleValue: value };
  }
  return { stringValue: String(value) };
}

function otlpAttributes(input) {
  return Object.entries(input)
    .filter(
      ([key, value]) =>
        value !== undefined &&
        value !== null &&
        !/email|password|token|cookie|user|session/i.test(key)
    )
    .map(([key, value]) => ({ key, value: attrValue(value) }));
}

function resourceAttributes(config) {
  return otlpAttributes({ 'service.name': config.serviceName });
}

function buildMetricPayload(config, input) {
  return {
    resourceMetrics: [
      {
        resource: { attributes: resourceAttributes(config) },
        scopeMetrics: [
          {
            scope: { name: 'project-one-client', version: '1.0.0' },
            metrics: [
              {
                name: 'web.page.load',
                unit: 'ms',
                histogram: {
                  dataPoints: [
                    {
                      attributes: otlpAttributes({
                        'url.path': input.path,
                        'http.response.status_code': input.statusCode,
                      }),
                      count: '1',
                      sum: input.durationMs,
                      min: input.durationMs,
                      max: input.durationMs,
                    },
                  ],
                  aggregationTemporality: 2,
                },
              },
            ],
          },
        ],
      },
    ],
  };
}

function buildTracePayload(config, input, timeMs) {
  return {
    resourceSpans: [
      {
        resource: { attributes: resourceAttributes(config) },
        scopeSpans: [
          {
            scope: { name: 'project-one-client', version: '1.0.0' },
            spans: [
              {
                traceId: randomHex(16),
                spanId: randomHex(8),
                name: `GET ${input.path}`,
                kind: 3,
                startTimeUnixNano: String(
                  Math.trunc(timeMs - input.durationMs) * 1_000_000
                ),
                endTimeUnixNano: String(Math.trunc(timeMs) * 1_000_000),
                attributes: otlpAttributes({
                  'url.path': input.path,
                  'http.response.status_code': input.statusCode,
                }),
                status: { code: input.statusCode >= 500 ? 2 : 1 },
              },
            ],
          },
        ],
      },
    ],
  };
}

/**
 * Resuelve el estado inicial del cliente a partir de las opciones de `init`.
 * Nunca lanza: un init fallido devuelve el cliente deshabilitado.
 *
 * @param {{
 *   endpoint?: string | null,
 *   serviceName?: string | null,
 *   tracesSampleRate?: string | number | null,
 * }} initOptions
 * @param {Pick<Console, 'info' | 'warn'>} logger
 */
function resolveInitState(initOptions, logger) {
  try {
    const endpoint = normalizeEndpoint(initOptions.endpoint);
    const serviceName =
      typeof initOptions.serviceName === 'string' &&
      initOptions.serviceName.trim() !== ''
        ? initOptions.serviceName.trim()
        : DEFAULT_SERVICE_NAME;
    const tracesSampleRate = parseSampleRate(initOptions.tracesSampleRate);
    if (!endpoint) {
      logger.info(
        `Telemetry disabled: ${OTEL_ENDPOINT_ENV} is not set (no-op)`
      );
      return {
        current: { ...DISABLED_CONFIG, serviceName, tracesSampleRate },
        result: { enabled: false, reason: 'missing-endpoint' },
      };
    }
    logger.info(
      `Telemetry enabled: service=${serviceName} endpoint=${endpoint}`
    );
    return {
      current: { enabled: true, endpoint, serviceName, tracesSampleRate },
      result: { enabled: true },
    };
  } catch (error) {
    logger.warn(
      `Telemetry init failed; continuing without telemetry: ${error instanceof Error ? error.message : String(error)}`
    );
    return {
      current: { ...DISABLED_CONFIG },
      result: { enabled: false, reason: 'init-failed' },
    };
  }
}

/**
 * Construye el emisor OTLP del cliente: `sendBeacon` si existe, si no `fetch`.
 *
 * @param {{
 *   fetchImpl: (url: string, init?: Record<string, unknown>) => Promise<unknown>,
 *   sendBeacon: ((url: string, data: Blob) => boolean) | null,
 *   logger: Pick<Console, 'info' | 'warn'>,
 *   getConfig: () => { enabled: boolean, endpoint: string },
 * }} deps
 */
function createSendPayload({ fetchImpl, sendBeacon, logger, getConfig }) {
  return async function sendPayload(path, payload) {
    const current = getConfig();
    if (!current.enabled) return false;
    const url = `${current.endpoint}${path}`;
    const body = JSON.stringify(payload);
    try {
      if (typeof sendBeacon === 'function') {
        const blob = new Blob([body], { type: 'application/json' });
        return Boolean(sendBeacon(url, blob));
      }
      await fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        keepalive: true,
      });
      return true;
    } catch (error) {
      logger.warn(
        `Telemetry export failed (${path}); continuing: ${error instanceof Error ? error.message : String(error)}`
      );
      return false;
    }
  };
}

/**
 * Crea un cliente de telemetría aislado; dependencias inyectables para tests.
 *
 * @param {{
 *   fetchImpl?: (url: string, init?: Record<string, unknown>) => Promise<unknown>,
 *   sendBeacon?: ((url: string, data: Blob) => boolean) | null,
 *   logger?: Pick<Console, 'info' | 'warn'>,
 *   now?: () => Date,
 *   random?: () => number,
 * }} [options]
 */
export function createTelemetryClient(options = {}) {
  const defaultFetch = (url, init) => fetch(url, init);
  const fetchImpl = options.fetchImpl ?? defaultFetch;
  const sendBeacon = options.sendBeacon ?? null;
  const logger = options.logger ?? console;
  const now = options.now ?? (() => new Date());
  const random = options.random ?? Math.random;
  let current = { ...DISABLED_CONFIG };
  const sendPayload = createSendPayload({
    fetchImpl,
    sendBeacon,
    logger,
    getConfig: () => current,
  });

  return {
    /**
     * @param {{
     *   endpoint?: string | null,
     *   serviceName?: string | null,
     *   tracesSampleRate?: string | number | null,
     * }} [initOptions]
     */
    init(initOptions = {}) {
      const resolved = resolveInitState(initOptions, logger);
      current = resolved.current;
      return resolved.result;
    },

    isEnabled() {
      return current.enabled;
    },

    config() {
      return { ...current };
    },

    /**
     * Registra una carga de página (métrica + traza OTLP).
     *
     * @param {{ path?: string, durationMs?: number, statusCode?: number }} [input]
     * @returns {Promise<boolean>}
     */
    async recordPageLoad(input = {}) {
      if (!current.enabled) return false;
      try {
        const path = sanitizePath(input.path);
        const durationMs =
          Number.isFinite(input.durationMs) && input.durationMs >= 0
            ? input.durationMs
            : 0;
        const statusCode = Number.isFinite(input.statusCode)
          ? Math.trunc(input.statusCode)
          : 200;
        const request = { path, durationMs, statusCode };
        const shouldTrace =
          current.tracesSampleRate >= 1 ||
          (current.tracesSampleRate > 0 && random() < current.tracesSampleRate);
        const results = await Promise.all([
          sendPayload('/v1/metrics', buildMetricPayload(current, request)),
          shouldTrace
            ? sendPayload(
                '/v1/traces',
                buildTracePayload(current, request, now().getTime())
              )
            : Promise.resolve(false),
        ]);
        return results.some(Boolean);
      } catch (error) {
        logger.warn(
          `Telemetry page-load recording failed; continuing: ${error instanceof Error ? error.message : String(error)}`
        );
        return false;
      }
    },
  };
}

/** Singleton del bundle; `main.jsx` lo inicializa diferido a idle. */
export const telemetry = createTelemetryClient();

/**
 * Inicializa desde el env público de Vite.
 *
 * @param {Record<string, string | undefined>} [env]
 * @param {ReturnType<typeof createTelemetryClient>} [client]
 */
export function initTelemetryFromEnv(env = {}, client = telemetry) {
  return client.init({
    endpoint: env[OTEL_ENDPOINT_ENV],
    serviceName: env[OTEL_SERVICE_NAME_ENV],
    tracesSampleRate: env[OTEL_TRACES_SAMPLE_RATE_ENV],
  });
}
