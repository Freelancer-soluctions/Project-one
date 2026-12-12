import { describe, expect, it, vi } from 'vitest';
import type { ErrorRequestHandler, Request, Response } from 'express';
import {
  createSentryClient,
  DEFAULT_TRACES_SAMPLE_RATE,
  parseSampleRate,
  requestPath,
  scrubEvent,
  type SentryAdapter,
} from './sentry.js';

function fakeSdk(overrides: Partial<SentryAdapter> = {}): SentryAdapter {
  return {
    init: vi.fn(),
    captureException: vi.fn(),
    ...overrides,
  };
}

function silentLogger() {
  return { info: vi.fn(), warn: vi.fn() };
}

function runMiddleware(
  middleware: ErrorRequestHandler,
  req: Partial<Request>,
  res: Partial<Response>
): unknown[] {
  const next = vi.fn();
  middleware(new Error('boom'), req as Request, res as Response, next as never);
  return next.mock.calls[0] ?? [];
}

describe('parseSampleRate (unit)', () => {
  it('acepta números y strings dentro de [0,1]', () => {
    expect(parseSampleRate(0.25)).toBe(0.25);
    expect(parseSampleRate('0.5')).toBe(0.5);
    expect(parseSampleRate(0)).toBe(0);
    expect(parseSampleRate('1')).toBe(1);
  });

  it('cae al default con ausente, inválido o fuera de rango', () => {
    expect(parseSampleRate(undefined)).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate(null)).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate('nope')).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate('')).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate(-1)).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate(2)).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate(Number.NaN)).toBe(DEFAULT_TRACES_SAMPLE_RATE);
  });
});

describe('requestPath (unit)', () => {
  it('deja solo el path y elimina la query string', () => {
    expect(requestPath('/api/v1/users?token=secret')).toBe('/api/v1/users');
    expect(requestPath('https://api.example.com/health?x=1&y=2')).toBe(
      '/health'
    );
    expect(requestPath(undefined)).toBe('');
  });
});

describe('scrubEvent (unit)', () => {
  it('conserva método/path/status y elimina PII del request', () => {
    const event = {
      message: 'boom',
      request: {
        method: 'GET',
        url: 'https://api.example.com/orders?token=abc',
        headers: { authorization: 'Bearer secret', cookie: 'session=1' },
        cookies: { session: '1' },
        query_string: 'token=abc',
        data: { password: 'x' },
      },
      user: { id: '1', email: 'a@b.c', ip_address: '10.0.0.1' },
    };

    const scrubbed = scrubEvent(event);

    expect(scrubbed.request).toEqual({ method: 'GET', url: '/orders' });
    expect(scrubbed.user).toBeUndefined();
    // No muta el evento original.
    expect(event.request.headers).toBeDefined();
    expect(event.user).toBeDefined();
  });

  it('tolera eventos sin request ni user', () => {
    expect(scrubEvent({ message: 'x' })).toEqual({ message: 'x' });
  });
});

describe('createSentryClient (unit)', () => {
  it('sin DSN es no-op: no inicializa y lo anuncia', () => {
    const sdk = fakeSdk();
    const logger = silentLogger();
    const client = createSentryClient({ sdk, logger });

    const result = client.init({});

    expect(result).toEqual({ enabled: false, reason: 'missing-dsn' });
    expect(client.isEnabled()).toBe(false);
    expect(sdk.init).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('no-op'));
  });

  it('con DSN inicializa con environment, release y sampling', () => {
    const sdk = fakeSdk();
    const client = createSentryClient({ sdk, logger: silentLogger() });

    const result = client.init({
      dsn: 'https://public@o1.ingest.sentry.io/1',
      environment: 'staging',
      release: 'abc123',
      tracesSampleRate: '0.2',
    });

    expect(result).toEqual({ enabled: true });
    expect(client.isEnabled()).toBe(true);
    expect(sdk.init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: 'https://public@o1.ingest.sentry.io/1',
        environment: 'staging',
        release: 'abc123',
        tracesSampleRate: 0.2,
        beforeSend: scrubEvent,
      })
    );
  });

  it('no pasa environment/release vacíos al SDK', () => {
    const sdk = fakeSdk();
    const client = createSentryClient({ sdk, logger: silentLogger() });

    client.init({ dsn: 'https://public@o1.ingest.sentry.io/1' });

    const options = vi.mocked(sdk.init).mock.calls[0]?.[0];
    expect(options).not.toHaveProperty('environment');
    expect(options).not.toHaveProperty('release');
  });

  it('un init que lanza no rompe: warn y disabled', () => {
    const sdk = fakeSdk({
      init: vi.fn(() => {
        throw new Error('invalid dsn');
      }),
    });
    const logger = silentLogger();
    const client = createSentryClient({ sdk, logger });

    const result = client.init({ dsn: 'bad' });

    expect(result).toEqual({ enabled: false, reason: 'init-failed' });
    expect(client.isEnabled()).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('invalid dsn')
    );
  });

  it('tolera errores de init que no son Error', () => {
    const sdk = fakeSdk({
      init: vi.fn(() => {
        throw 'boom';
      }),
    });
    const logger = silentLogger();
    const client = createSentryClient({ sdk, logger });

    client.init({ dsn: 'bad' });

    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('boom'));
  });

  it('el middleware es pass-through cuando Sentry está deshabilitado', () => {
    const sdk = fakeSdk();
    const client = createSentryClient({ sdk, logger: silentLogger() });

    const forwarded = runMiddleware(client.errorMiddleware, {}, {});

    expect(sdk.captureException).not.toHaveBeenCalled();
    expect(forwarded[0]).toBeInstanceOf(Error);
  });

  it('el middleware captura con method/path/status y delega el error', () => {
    const sdk = fakeSdk();
    const client = createSentryClient({ sdk, logger: silentLogger() });
    client.init({ dsn: 'https://public@o1.ingest.sentry.io/1' });

    const next = vi.fn();
    const error = new Error('boom');
    client.errorMiddleware(
      error,
      {
        method: 'POST',
        originalUrl: '/api/v1/orders?x=1',
        url: '/api/v1/orders',
      } as Request,
      { statusCode: 502 } as Response,
      next as never
    );

    expect(sdk.captureException).toHaveBeenCalledWith(error, {
      tags: {
        http_method: 'POST',
        http_path: '/api/v1/orders',
        http_status: '502',
      },
    });
    expect(next).toHaveBeenCalledWith(error);
  });

  it('un fallo de captura no impide delegar el error', () => {
    const sdk = fakeSdk({
      captureException: vi.fn(() => {
        throw new Error('sentry down');
      }),
    });
    const logger = silentLogger();
    const client = createSentryClient({ sdk, logger });
    client.init({ dsn: 'https://public@o1.ingest.sentry.io/1' });

    const forwarded = runMiddleware(
      client.errorMiddleware,
      { method: 'GET', url: '/health' },
      { statusCode: 500 }
    );

    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('Sentry capture failed')
    );
    expect(forwarded[0]).toBeInstanceOf(Error);
  });
});
