// ============================================================================
// sentry.ts — error tracking fail-closed (change `cd-observability-sentry`)
// ============================================================================
// Contrato (docs/ci-cd/observability-sentry.md):
//
//   1. Sin `SENTRY_DSN` no hay init ni red: la app arranca igual y los tests
//      corren sin mocks del SDK.
//   2. Un init que lanza (DSN inválido, red rota) se registra como warning y
//      la app sigue: Sentry NUNCA bloquea el boot.
//   3. `beforeSend` recorta PII: se conservan método, path y status; se
//      eliminan headers, cookies, query string, body y usuario.
//   4. Release = SHA desplegado (`SENTRY_RELEASE`), environment = `NODE_ENV`:
//      la correlación error↔deploy es el criterio de aceptación del Stage 6.
// ============================================================================

import * as Sentry from '@sentry/node';
import type { Event, NodeOptions } from '@sentry/node';
import type { ErrorRequestHandler, Request, Response } from 'express';
import { PRISMA_CODE_HTTP_MAP } from '../middleware/errorHandler.js';

export const DEFAULT_TRACES_SAMPLE_RATE = 0.1;

export interface SentryInitOptions {
  dsn?: string | null | undefined;
  environment?: string | undefined;
  release?: string | undefined;
  tracesSampleRate?: string | number | null | undefined;
  logger?: Pick<Console, 'info' | 'warn'> | undefined;
}

export interface SentryInitResult {
  enabled: boolean;
  reason?: string;
}

/** Adaptador mínimo del SDK: permite testear sin red ni estado global. */
export interface SentryAdapter {
  init(options: NodeOptions): void;
  captureException(
    error: unknown,
    captureContext?: { tags?: Record<string, string> }
  ): void;
}

/**
 * Normaliza `SENTRY_TRACES_SAMPLE_RATE` a [0, 1]. Valor ausente, no numérico o
 * fuera de rango => default conservador (0.1).
 */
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

/** Reduce una URL a su path (sin query string) para no filtrar parámetros. */
export function requestPath(url: string | undefined): string {
  if (!url) return '';
  try {
    return new URL(url, 'http://localhost').pathname;
  } catch {
    return url.split('?')[0] ?? '';
  }
}

/**
 * `beforeSend`: deja solo método, path y status del request. Elimina headers
 * (Authorization/Cookie incluidos), query string, body y datos de usuario.
 * Es puro: no muta el evento original.
 */
export function scrubEvent<T extends Event>(event: T): T {
  const scrubbed = { ...event } as Event;
  const request = event.request;
  if (request) {
    const requestData: { method?: string; url: string } = {
      url: requestPath(request.url),
    };
    if (request.method) requestData.method = request.method;
    scrubbed.request = requestData;
  }
  // El usuario (email, id, ip) es PII: Sentry lo recibe como `user` aparte.
  delete scrubbed.user;
  // Breadcrumbs y spans pueden filtrar query strings en URLs; se recortan.
  if (Array.isArray(scrubbed.breadcrumbs)) {
    scrubbed.breadcrumbs = scrubbed.breadcrumbs.map((b) => {
      const data =
        b && typeof b.data === 'object' && b.data
          ? { ...(b.data as Record<string, unknown>) }
          : b?.data;
      if (data && typeof data === 'object') {
        const url = (data as Record<string, unknown>)['url'];
        if (url !== undefined) {
          (data as Record<string, unknown>)['url'] = requestPath(String(url));
        }
      }
      return { ...b, data } as (typeof scrubbed.breadcrumbs)[number];
    });
  }
  if (Array.isArray(scrubbed.spans)) {
    scrubbed.spans = scrubbed.spans.map((s) => {
      if (s && typeof s.description === 'string') {
        return { ...s, description: requestPath(s.description) };
      }
      return s;
    });
  }
  return scrubbed as T;
}

/** Deriva el status HTTP de un error, replicando la lógica de errorHandler. */
function deriveHttpStatus(error: unknown, res: Response): number {
  const e = error as { statusCode?: number; status?: number; code?: string };
  if (typeof e?.statusCode === 'number') return e.statusCode;
  if (typeof e?.status === 'number') return e.status;
  if (typeof e?.code === 'string' && PRISMA_CODE_HTTP_MAP[e.code]) {
    return PRISMA_CODE_HTTP_MAP[e.code] ?? 500;
  }
  return res.statusCode || 500;
}

export interface SentryClient {
  init(options?: SentryInitOptions): SentryInitResult;
  isEnabled(): boolean;
  errorMiddleware: ErrorRequestHandler;
}

/**
 * Crea un cliente Sentry aislado. `sdk` es inyectable para tests; el singleton
 * de producción vive al final de este módulo.
 */
export function createSentryClient(
  options: {
    sdk?: SentryAdapter;
    logger?: Pick<Console, 'info' | 'warn'>;
  } = {}
): SentryClient {
  const sdk: SentryAdapter = options.sdk ?? Sentry;
  const logger = options.logger ?? console;
  let enabled = false;

  return {
    init(initOptions: SentryInitOptions = {}): SentryInitResult {
      const dsn = initOptions.dsn;
      if (!dsn) {
        logger.info('Sentry disabled: SENTRY_DSN is not set (no-op)');
        enabled = false;
        return { enabled: false, reason: 'missing-dsn' };
      }
      try {
        const nodeOptions: NodeOptions = {
          dsn,
          tracesSampleRate: parseSampleRate(initOptions.tracesSampleRate),
          beforeSend: scrubEvent,
        };
        if (initOptions.environment)
          nodeOptions.environment = initOptions.environment;
        if (initOptions.release) nodeOptions.release = initOptions.release;
        sdk.init(nodeOptions);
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

    isEnabled(): boolean {
      return enabled;
    },

    // capture-first: captura y delega en el error handler existente, que es
    // quien responde al cliente. Se registra ANTES de `errorHandler`.
    errorMiddleware(error, req, res, next): void {
      if (enabled) {
        const request = req as Request;
        try {
          sdk.captureException(error, {
            tags: {
              http_method: request.method,
              http_path: requestPath(request.originalUrl ?? request.url),
              http_status: String(deriveHttpStatus(error, res)),
            },
          });
        } catch (captureError) {
          logger.warn(
            `Sentry capture failed: ${captureError instanceof Error ? captureError.message : String(captureError)}`
          );
        }
      }
      next(error);
    },
  };
}

/** Singleton del proceso. `bin/index.ts` llama a `init`; `app.ts` usa el middleware. */
export const sentry = createSentryClient();
