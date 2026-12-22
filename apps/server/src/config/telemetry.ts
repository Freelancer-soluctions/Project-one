// ============================================================================
// telemetry.ts — instrumentación OpenTelemetry fail-closed del servidor
// (change `cd-stage11-observability-stack`, ADR-003).
// ============================================================================
// Contrato (docs/ci-cd/stage11-observability-stack.md):
//
//   1. Sin `OTEL_EXPORTER_OTLP_ENDPOINT` no hay init ni red: la app arranca
//      igual y los tests corren sin colector.
//   2. Un endpoint inválido, un export fallido o un timeout se registran como
//      warning y la app continúa: telemetría NUNCA lanza ni bloquea requests.
//   3. Exporta OTLP/HTTP JSON (`/v1/traces`, `/v1/metrics`, `/v1/logs`) sin
//      dependencias extra. Las métricas HTTP también se exponen en `/metrics`
//      (prom-client) para Prometheus.
//   4. PII fuera: solo método, path sin query string, status y duración. Se
//      descartan atributos sensibles (email, token, cookie, password, user).
// ============================================================================

import { randomBytes } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import {
  httpRequestDurationMs,
  httpRequestsTotal,
} from '../socket/monitor/metrics.js';

export const OTEL_ENDPOINT_ENV = 'OTEL_EXPORTER_OTLP_ENDPOINT';
export const OTEL_SERVICE_NAME_ENV = 'OTEL_SERVICE_NAME';
export const OTEL_TRACES_SAMPLE_RATE_ENV = 'OTEL_TRACES_SAMPLER_ARG';
export const DEFAULT_SERVICE_NAME = 'project-one-server';
export const DEFAULT_TRACES_SAMPLE_RATE = 0.1;
export const DEFAULT_EXPORT_TIMEOUT_MS = 2000;
export const DURATION_BUCKETS_MS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500];

export type TelemetryLogger = Pick<Console, 'info' | 'warn'>;
export type TelemetryFetch = (
  url: string,
  init: RequestInit
) => Promise<unknown>;

export interface TelemetryInitOptions {
  endpoint?: string | null | undefined;
  serviceName?: string | null | undefined;
  tracesSampleRate?: string | number | null | undefined;
  environment?: string | null | undefined;
  timeoutMs?: number | undefined;
}

export interface TelemetryInitResult {
  enabled: boolean;
  reason?: string;
}

export interface TelemetryConfig {
  enabled: boolean;
  endpoint: string;
  serviceName: string;
  tracesSampleRate: number;
  environment: string;
  timeoutMs: number;
}

export interface RequestTelemetryInput {
  method?: string | undefined;
  path?: string | undefined;
  statusCode?: number | undefined;
  durationMs?: number | undefined;
  trafficMarker?: string | undefined;
}

export interface TelemetryClient {
  init(options?: TelemetryInitOptions): TelemetryInitResult;
  isEnabled(): boolean;
  config(): Readonly<TelemetryConfig>;
  recordRequest(input?: RequestTelemetryInput): Promise<boolean>;
  recordLog(
    level: 'debug' | 'info' | 'warn' | 'error',
    message: string,
    attributes?: Record<string, unknown>
  ): Promise<boolean>;
  middleware: (req: Request, res: Response, next: NextFunction) => void;
}

const DISABLED_CONFIG: TelemetryConfig = {
  enabled: false,
  endpoint: '',
  serviceName: DEFAULT_SERVICE_NAME,
  tracesSampleRate: DEFAULT_TRACES_SAMPLE_RATE,
  environment: 'unknown',
  timeoutMs: DEFAULT_EXPORT_TIMEOUT_MS,
};

const SENSITIVE_ATTRIBUTE_RE =
  /(email|password|passwd|secret|token|cookie|authorization|user|session)/i;

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/** Normaliza el sampling a [0, 1]; ausente/inválido => 0.1. */
export function parseSampleRate(
  raw: string | number | null | undefined
): number {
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

/** URL http(s) válida sin credenciales ni query; null si es inválida. */
export function normalizeEndpoint(raw: unknown): string | null {
  if (!nonEmptyString(raw)) return null;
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

/** Deja solo el path (sin query string ni hash). */
export function sanitizePath(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') return '/';
  const raw = value.split('?')[0]?.split('#')[0] ?? '/';
  if (raw.startsWith('/')) return raw;
  try {
    return new URL(raw, 'http://localhost').pathname;
  } catch {
    return '/';
  }
}

export type TrafficMarker = 'user' | 'smoke' | 'load' | 'pentest';

export const TRAFFIC_MARKERS: ReadonlyArray<{
  marker: Exclude<TrafficMarker, 'user'>;
  header: string;
  headerValue: string;
  userAgentPrefix: string;
}> = [
  {
    marker: 'smoke',
    header: 'x-smoke-prod',
    headerValue: 'true',
    userAgentPrefix: 'project-one-smoke-prod/',
  },
  {
    marker: 'load',
    header: 'x-load-test',
    headerValue: 'true',
    userAgentPrefix: 'project-one-load/',
  },
  {
    marker: 'pentest',
    header: 'x-pentest',
    headerValue: 'true',
    userAgentPrefix: 'project-one-pentest/',
  },
];

/** Clasifica el tráfico como user/smoke/load/pentest (exclusión del SLI). */
export function classifyTrafficMarker(
  input: {
    headers?: Record<string, unknown> | undefined;
    userAgent?: string | undefined;
  } = {}
): TrafficMarker {
  const headers = input.headers ?? {};
  const normalized = new Map<string, string>();
  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined || value === null) continue;
    normalized.set(
      key.toLowerCase(),
      Array.isArray(value) ? value.join(',') : String(value)
    );
  }
  const rawUserAgent =
    typeof input.userAgent === 'string' && input.userAgent.trim() !== ''
      ? input.userAgent
      : (normalized.get('user-agent') ?? '');
  const userAgent = rawUserAgent.trim().toLowerCase();
  for (const def of TRAFFIC_MARKERS) {
    const headerValue = normalized.get(def.header);
    if (
      typeof headerValue === 'string' &&
      headerValue.trim().toLowerCase() === def.headerValue
    ) {
      return def.marker;
    }
    if (userAgent.startsWith(def.userAgentPrefix)) return def.marker;
  }
  return 'user';
}

function normalizeTrafficMarker(value: unknown): TrafficMarker {
  const marker = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return marker === 'smoke' || marker === 'load' || marker === 'pentest'
    ? marker
    : 'user';
}

/** Configuración parseada desde variables de entorno (fail-closed). */
export function parseTelemetryConfig(
  env: Readonly<Record<string, string | undefined>> = process.env
): TelemetryConfig {
  const endpoint = normalizeEndpoint(env[OTEL_ENDPOINT_ENV]);
  const serviceName = nonEmptyString(env[OTEL_SERVICE_NAME_ENV])
    ? env[OTEL_SERVICE_NAME_ENV].trim()
    : DEFAULT_SERVICE_NAME;
  const environment = nonEmptyString(env['NODE_ENV'])
    ? env['NODE_ENV'].trim()
    : 'unknown';
  const tracesSampleRate = parseSampleRate(env[OTEL_TRACES_SAMPLE_RATE_ENV]);
  if (!endpoint) {
    return {
      ...DISABLED_CONFIG,
      serviceName,
      tracesSampleRate,
      environment,
    };
  }
  return {
    enabled: true,
    endpoint,
    serviceName,
    tracesSampleRate,
    environment,
    timeoutMs: DEFAULT_EXPORT_TIMEOUT_MS,
  };
}

function randomHex(bytes: number): string {
  return randomBytes(bytes).toString('hex');
}

function nanos(ms: number): string {
  return String(Math.trunc(ms) * 1_000_000);
}

function attrValue(value: unknown): Record<string, unknown> {
  if (typeof value === 'boolean') return { boolValue: value };
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Number.isInteger(value)
      ? { intValue: String(value) }
      : { doubleValue: value };
  }
  return { stringValue: String(value) };
}

function otlpAttributes(
  input: Record<string, unknown> | undefined
): Array<{ key: string; value: Record<string, unknown> }> {
  if (!input) return [];
  const attributes: Array<{ key: string; value: Record<string, unknown> }> = [];
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === null) continue;
    if (SENSITIVE_ATTRIBUTE_RE.test(key)) continue;
    attributes.push({ key, value: attrValue(value) });
  }
  return attributes;
}

function resourceAttributes(
  config: TelemetryConfig
): Array<{ key: string; value: Record<string, unknown> }> {
  return otlpAttributes({
    'service.name': config.serviceName,
    'deployment.environment': config.environment,
  });
}

function histogramBucketCounts(durationMs: number): string[] {
  const counts = new Array<number>(DURATION_BUCKETS_MS.length + 1).fill(0);
  let index = DURATION_BUCKETS_MS.findIndex((bound) => durationMs <= bound);
  if (index === -1) index = DURATION_BUCKETS_MS.length;
  counts[index] = (counts[index] ?? 0) + 1;
  return counts.map((count) => String(count));
}

function buildMetricPayload(
  config: TelemetryConfig,
  input: {
    method: string;
    path: string;
    statusCode: number;
    durationMs: number;
    timeMs: number;
    trafficMarker: TrafficMarker;
  }
): Record<string, unknown> {
  const requestAttributes = otlpAttributes({
    'http.request.method': input.method,
    'url.path': input.path,
    'http.response.status_code': input.statusCode,
    'traffic.marker': input.trafficMarker,
  });
  const startNano = nanos(input.timeMs - input.durationMs);
  const endNano = nanos(input.timeMs);
  return {
    resourceMetrics: [
      {
        resource: { attributes: resourceAttributes(config) },
        scopeMetrics: [
          {
            scope: { name: 'project-one-server', version: '1.0.0' },
            metrics: [
              {
                name: 'http.server.request.duration',
                unit: 'ms',
                histogram: {
                  dataPoints: [
                    {
                      attributes: requestAttributes,
                      startTimeUnixNano: startNano,
                      timeUnixNano: endNano,
                      count: '1',
                      sum: input.durationMs,
                      min: input.durationMs,
                      max: input.durationMs,
                      bucketCounts: histogramBucketCounts(input.durationMs),
                    },
                  ],
                  aggregationTemporality: 2,
                },
              },
              {
                name: 'http.server.requests',
                unit: '1',
                sum: {
                  dataPoints: [
                    {
                      attributes: requestAttributes,
                      startTimeUnixNano: startNano,
                      timeUnixNano: endNano,
                      asInt: '1',
                    },
                  ],
                  aggregationTemporality: 2,
                  isMonotonic: true,
                },
              },
            ],
          },
        ],
      },
    ],
  };
}

function buildTracePayload(
  config: TelemetryConfig,
  input: {
    method: string;
    path: string;
    statusCode: number;
    durationMs: number;
    timeMs: number;
    trafficMarker: TrafficMarker;
  }
): Record<string, unknown> {
  return {
    resourceSpans: [
      {
        resource: { attributes: resourceAttributes(config) },
        scopeSpans: [
          {
            scope: { name: 'project-one-server', version: '1.0.0' },
            spans: [
              {
                traceId: randomHex(16),
                spanId: randomHex(8),
                name: `${input.method} ${input.path}`,
                kind: 2,
                startTimeUnixNano: nanos(input.timeMs - input.durationMs),
                endTimeUnixNano: nanos(input.timeMs),
                attributes: otlpAttributes({
                  'http.request.method': input.method,
                  'url.path': input.path,
                  'http.response.status_code': input.statusCode,
                  'traffic.marker': input.trafficMarker,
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

const LOG_SEVERITY: Record<
  'debug' | 'info' | 'warn' | 'error',
  { text: string; number: number }
> = {
  debug: { text: 'DEBUG', number: 5 },
  info: { text: 'INFO', number: 9 },
  warn: { text: 'WARN', number: 13 },
  error: { text: 'ERROR', number: 17 },
};

function buildLogPayload(
  config: TelemetryConfig,
  level: 'debug' | 'info' | 'warn' | 'error',
  message: string,
  attributes: Record<string, unknown> | undefined,
  timeMs: number
): Record<string, unknown> {
  const severity = LOG_SEVERITY[level] ?? LOG_SEVERITY.info;
  return {
    resourceLogs: [
      {
        resource: { attributes: resourceAttributes(config) },
        scopeLogs: [
          {
            scope: { name: 'project-one-server', version: '1.0.0' },
            logRecords: [
              {
                timeUnixNano: nanos(timeMs),
                severityText: severity.text,
                severityNumber: severity.number,
                body: { stringValue: message },
                attributes: otlpAttributes(attributes),
              },
            ],
          },
        ],
      },
    ],
  };
}

// eslint-disable-next-line max-lines-per-function
export function createTelemetryClient(
  options: {
    fetchImpl?: TelemetryFetch;
    logger?: TelemetryLogger;
    now?: () => Date;
    random?: () => number;
  } = {}
): TelemetryClient {
  const fetchImpl: TelemetryFetch =
    options.fetchImpl ?? ((url, init) => fetch(url, init));
  const logger = options.logger ?? console;
  const now = options.now ?? (() => new Date());
  const random = options.random ?? Math.random;
  let current: TelemetryConfig = { ...DISABLED_CONFIG };

  async function exportPayload(
    path: string,
    payload: Record<string, unknown>
  ): Promise<boolean> {
    if (!current.enabled) return false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), current.timeoutMs);
    try {
      await fetchImpl(`${current.endpoint}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      return true;
    } catch (error) {
      logger.warn(
        `Telemetry export failed (${path}); continuing: ${error instanceof Error ? error.message : String(error)}`
      );
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  const client: TelemetryClient = {
    init(initOptions: TelemetryInitOptions = {}): TelemetryInitResult {
      try {
        const endpoint = normalizeEndpoint(initOptions.endpoint);
        const serviceName = nonEmptyString(initOptions.serviceName)
          ? initOptions.serviceName.trim()
          : DEFAULT_SERVICE_NAME;
        const environment = nonEmptyString(initOptions.environment)
          ? initOptions.environment.trim()
          : 'unknown';
        const tracesSampleRate = parseSampleRate(initOptions.tracesSampleRate);
        if (!endpoint) {
          current = {
            ...DISABLED_CONFIG,
            serviceName,
            tracesSampleRate,
            environment,
          };
          logger.info(
            `Telemetry disabled: ${OTEL_ENDPOINT_ENV} is not set (no-op)`
          );
          return { enabled: false, reason: 'missing-endpoint' };
        }
        const timeoutMs =
          typeof initOptions.timeoutMs === 'number' &&
          Number.isFinite(initOptions.timeoutMs) &&
          initOptions.timeoutMs > 0
            ? initOptions.timeoutMs
            : DEFAULT_EXPORT_TIMEOUT_MS;
        current = {
          enabled: true,
          endpoint,
          serviceName,
          tracesSampleRate,
          environment,
          timeoutMs,
        };
        logger.info(
          `Telemetry enabled: service=${serviceName} endpoint=${endpoint}`
        );
        return { enabled: true };
      } catch (error) {
        current = { ...DISABLED_CONFIG };
        logger.warn(
          `Telemetry init failed; continuing without telemetry: ${error instanceof Error ? error.message : String(error)}`
        );
        return { enabled: false, reason: 'init-failed' };
      }
    },

    isEnabled() {
      return current.enabled;
    },

    config() {
      return { ...current };
    },

    async recordRequest(input: RequestTelemetryInput = {}): Promise<boolean> {
      if (!current.enabled) return false;
      try {
        const method = nonEmptyString(input.method)
          ? input.method.trim().toUpperCase()
          : 'GET';
        const path = sanitizePath(input.path);
        const statusCode = Number.isFinite(input.statusCode)
          ? Math.trunc(input.statusCode as number)
          : 0;
        const durationMs =
          Number.isFinite(input.durationMs) && (input.durationMs as number) >= 0
            ? (input.durationMs as number)
            : 0;
        const trafficMarker = normalizeTrafficMarker(input.trafficMarker);
        const timeMs = now().getTime();
        try {
          httpRequestsTotal.inc({
            method,
            status_code: String(statusCode),
            traffic_marker: trafficMarker,
          });
          httpRequestDurationMs.observe(
            {
              method,
              status_code: String(statusCode),
              traffic_marker: trafficMarker,
            },
            durationMs
          );
        } catch {
          // Las métricas Prometheus nunca rompen el request.
        }
        const metricPayload = buildMetricPayload(current, {
          method,
          path,
          statusCode,
          durationMs,
          timeMs,
          trafficMarker,
        });
        const shouldTrace =
          current.tracesSampleRate >= 1 ||
          (current.tracesSampleRate > 0 && random() < current.tracesSampleRate);
        const results = await Promise.all([
          exportPayload('/v1/metrics', metricPayload),
          shouldTrace
            ? exportPayload(
                '/v1/traces',
                buildTracePayload(current, {
                  method,
                  path,
                  statusCode,
                  durationMs,
                  timeMs,
                  trafficMarker,
                })
              )
            : Promise.resolve(false),
        ]);
        return results.some(Boolean);
      } catch (error) {
        logger.warn(
          `Telemetry request recording failed; continuing: ${error instanceof Error ? error.message : String(error)}`
        );
        return false;
      }
    },

    async recordLog(
      level: 'debug' | 'info' | 'warn' | 'error',
      message: string,
      attributes?: Record<string, unknown>
    ): Promise<boolean> {
      if (!current.enabled) return false;
      try {
        return await exportPayload(
          '/v1/logs',
          buildLogPayload(current, level, message, attributes, now().getTime())
        );
      } catch (error) {
        logger.warn(
          `Telemetry log recording failed; continuing: ${error instanceof Error ? error.message : String(error)}`
        );
        return false;
      }
    },

    middleware(req: Request, res: Response, next: NextFunction): void {
      if (!current.enabled) {
        next();
        return;
      }
      const startedAt = now().getTime();
      res.once('finish', () => {
        const durationMs = Math.max(0, now().getTime() - startedAt);
        const path = sanitizePath(req.path);
        const trafficMarker = classifyTrafficMarker({
          headers: req.headers as Record<string, unknown>,
          userAgent:
            typeof req.headers?.['user-agent'] === 'string'
              ? req.headers['user-agent']
              : undefined,
        });
        void client.recordRequest({
          method: req.method,
          path,
          statusCode: res.statusCode,
          durationMs,
          trafficMarker,
        });
        if (res.statusCode >= 500) {
          void client.recordLog('error', 'http_request_failed', {
            method: req.method,
            path,
            status_code: res.statusCode,
          });
        }
      });
      next();
    },
  };

  return client;
}

/** Singleton del servidor; `bin/index.ts` lo inicializa con `initTelemetryFromEnv`. */
export const telemetry = createTelemetryClient();

/** Inicializa la telemetría del servidor desde variables de entorno. */
export function initTelemetryFromEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
  client: TelemetryClient = telemetry
): TelemetryInitResult {
  return client.init({
    endpoint: env[OTEL_ENDPOINT_ENV],
    serviceName: env[OTEL_SERVICE_NAME_ENV],
    tracesSampleRate: env[OTEL_TRACES_SAMPLE_RATE_ENV],
    environment: env['NODE_ENV'],
  });
}
