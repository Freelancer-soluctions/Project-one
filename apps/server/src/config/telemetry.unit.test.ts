import { describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import {
  DEFAULT_SERVICE_NAME,
  DEFAULT_TRACES_SAMPLE_RATE,
  OTEL_ENDPOINT_ENV,
  OTEL_SERVICE_NAME_ENV,
  OTEL_TRACES_SAMPLE_RATE_ENV,
  classifyTrafficMarker,
  createTelemetryClient,
  initTelemetryFromEnv,
  normalizeEndpoint,
  parseSampleRate,
  parseTelemetryConfig,
  sanitizePath,
  type TelemetryFetch,
} from './telemetry.js';

function silentLogger() {
  return { info: vi.fn(), warn: vi.fn() };
}

function fetchMock(): TelemetryFetch & ReturnType<typeof vi.fn> {
  return vi.fn().mockResolvedValue({ ok: true }) as unknown as TelemetryFetch &
    ReturnType<typeof vi.fn>;
}

function bodyOf(call: unknown[]): Record<string, unknown> {
  const init = call[1] as RequestInit;
  return JSON.parse(String(init.body)) as Record<string, unknown>;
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
    expect(parseSampleRate('')).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate('  ')).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate('nope')).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate(-0.1)).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate(1.1)).toBe(DEFAULT_TRACES_SAMPLE_RATE);
  });
});

describe('normalizeEndpoint / sanitizePath (unit)', () => {
  it('acepta http(s) y quita la barra final', () => {
    expect(normalizeEndpoint('http://collector:4318/')).toBe(
      'http://collector:4318'
    );
    expect(normalizeEndpoint(' https://otlp.example.com/otlp ')).toBe(
      'https://otlp.example.com/otlp'
    );
  });

  it('rechaza endpoints inválidos o con secretos/query', () => {
    expect(normalizeEndpoint(undefined)).toBeNull();
    expect(normalizeEndpoint('')).toBeNull();
    expect(normalizeEndpoint('ftp://collector:4318')).toBeNull();
    expect(normalizeEndpoint('http://user:pass@collector:4318')).toBeNull();
    expect(normalizeEndpoint('http://collector:4318?token=1')).toBeNull();
    expect(normalizeEndpoint('not a url')).toBeNull();
  });

  it('deja solo el path sin query string ni hash', () => {
    expect(sanitizePath('/api/v1/users?token=secret#frag')).toBe(
      '/api/v1/users'
    );
    expect(sanitizePath('https://api.example.com/health?x=1')).toBe('/health');
    expect(sanitizePath(undefined)).toBe('/');
  });
});

describe('parseTelemetryConfig (unit)', () => {
  it('sin endpoint es fail-closed (disabled)', () => {
    const config = parseTelemetryConfig({});
    expect(config.enabled).toBe(false);
    expect(config.endpoint).toBe('');
    expect(config.serviceName).toBe(DEFAULT_SERVICE_NAME);
    expect(config.tracesSampleRate).toBe(DEFAULT_TRACES_SAMPLE_RATE);
  });

  it('con endpoint válido habilita y usa defaults', () => {
    const config = parseTelemetryConfig({
      [OTEL_ENDPOINT_ENV]: 'http://collector:4318/',
      [OTEL_SERVICE_NAME_ENV]: 'custom-server',
      [OTEL_TRACES_SAMPLE_RATE_ENV]: '0.5',
      NODE_ENV: 'staging',
    });
    expect(config).toMatchObject({
      enabled: true,
      endpoint: 'http://collector:4318',
      serviceName: 'custom-server',
      tracesSampleRate: 0.5,
      environment: 'staging',
    });
  });

  it('un endpoint inválido no lanza y queda disabled', () => {
    const config = parseTelemetryConfig({
      [OTEL_ENDPOINT_ENV]: 'invalid://collector',
    });
    expect(config.enabled).toBe(false);
  });
});

describe('createTelemetryClient (unit)', () => {
  it('sin endpoint es no-op: no exporta ni lanza', async () => {
    const fetchImpl = fetchMock();
    const logger = silentLogger();
    const client = createTelemetryClient({ fetchImpl, logger });

    expect(client.init({})).toEqual({
      enabled: false,
      reason: 'missing-endpoint',
    });
    expect(client.isEnabled()).toBe(false);
    await expect(
      client.recordRequest({ method: 'GET', path: '/health' })
    ).resolves.toBe(false);
    await expect(client.recordLog('info', 'hola')).resolves.toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('no-op'));
  });

  it('con endpoint exporta métricas + traza OTLP sin PII', async () => {
    const fetchImpl = fetchMock();
    const client = createTelemetryClient({
      fetchImpl,
      logger: silentLogger(),
      now: () => new Date('2026-12-21T12:00:00Z'),
      random: () => 0.5,
    });
    expect(
      client.init({
        endpoint: 'http://collector:4318/',
        serviceName: 'api-test',
        tracesSampleRate: 1,
      })
    ).toEqual({ enabled: true });

    const ok = await client.recordRequest({
      method: 'get',
      path: '/api/v1/users?token=secret',
      statusCode: 200,
      durationMs: 12,
    });

    expect(ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const urls = fetchImpl.mock.calls.map((call) => call[0]);
    expect(urls).toContain('http://collector:4318/v1/metrics');
    expect(urls).toContain('http://collector:4318/v1/traces');
    const traceCall = fetchImpl.mock.calls.find((call) =>
      String(call[0]).endsWith('/v1/traces')
    );
    expect(traceCall).toBeDefined();
    const traceBody = bodyOf(traceCall!);
    const traceText = JSON.stringify(traceBody);
    expect(traceText).toContain('api-test');
    expect(traceText).toContain('/api/v1/users');
    expect(traceText).not.toContain('token=secret');
    const metricCall = fetchImpl.mock.calls.find((call) =>
      String(call[0]).endsWith('/v1/metrics')
    );
    const metricBody = bodyOf(metricCall!);
    expect(JSON.stringify(metricBody)).toContain(
      'http.server.request.duration'
    );
    expect((metricCall![1] as RequestInit).headers).toMatchObject({
      'content-type': 'application/json',
    });
  });

  it('con sampling 0 exporta métricas pero no trazas', async () => {
    const fetchImpl = fetchMock();
    const client = createTelemetryClient({
      fetchImpl,
      logger: silentLogger(),
      random: () => 0,
    });
    client.init({
      endpoint: 'http://collector:4318',
      tracesSampleRate: 0,
    });

    await client.recordRequest({ method: 'GET', path: '/health' });

    const urls = fetchImpl.mock.calls.map((call) => call[0]);
    expect(urls).toEqual(['http://collector:4318/v1/metrics']);
  });

  it('un export fallido se loguea y no lanza', async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValue(
        new Error('network down')
      ) as unknown as TelemetryFetch & ReturnType<typeof vi.fn>;
    const logger = silentLogger();
    const client = createTelemetryClient({ fetchImpl, logger });
    client.init({
      endpoint: 'http://collector:4318',
      tracesSampleRate: 1,
    });

    await expect(
      client.recordRequest({ method: 'GET', path: '/health' })
    ).resolves.toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('Telemetry export failed')
    );
  });

  it('recordLog exporta /v1/logs y descarta atributos sensibles', async () => {
    const fetchImpl = fetchMock();
    const client = createTelemetryClient({
      fetchImpl,
      logger: silentLogger(),
      now: () => new Date('2026-12-21T12:00:00Z'),
    });
    client.init({ endpoint: 'http://collector:4318' });

    await expect(
      client.recordLog('error', 'http_request_failed', {
        path: '/orders',
        email: 'a@b.c',
        token: 'secret',
        status_code: 500,
      })
    ).resolves.toBe(true);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]![0]).toBe('http://collector:4318/v1/logs');
    const bodyText = JSON.stringify(bodyOf(fetchImpl.mock.calls[0]!));
    expect(bodyText).toContain('http_request_failed');
    expect(bodyText).toContain('/orders');
    expect(bodyText).not.toContain('a@b.c');
    expect(bodyText).not.toContain('secret');
  });

  it('middleware registra el request al terminar y llama next', async () => {
    const fetchImpl = fetchMock();
    let finish: (() => void) | undefined;
    const client = createTelemetryClient({
      fetchImpl,
      logger: silentLogger(),
      now: () => new Date('2026-12-21T12:00:00Z'),
      random: () => 0,
    });
    client.init({ endpoint: 'http://collector:4318' });
    const req = { method: 'GET', path: '/health' } as Request;
    const res = {
      statusCode: 200,
      once: vi.fn((event: string, callback: () => void) => {
        if (event === 'finish') finish = callback;
      }),
    } as unknown as Response;
    const next = vi.fn() as NextFunction;

    client.middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(finish).toBeDefined();
    finish?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://collector:4318/v1/metrics',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('middleware sin endpoint solo llama next (no-op)', () => {
    const fetchImpl = fetchMock();
    const client = createTelemetryClient({
      fetchImpl,
      logger: silentLogger(),
    });
    const req = { method: 'GET', path: '/health' } as Request;
    const res = {
      statusCode: 200,
      once: vi.fn(),
    } as unknown as Response;
    const next = vi.fn() as NextFunction;

    client.middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.once).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('initTelemetryFromEnv inyecta endpoint/servicio/sampling', () => {
    const client = createTelemetryClient({
      fetchImpl: fetchMock(),
      logger: silentLogger(),
    });
    const result = initTelemetryFromEnv(
      {
        [OTEL_ENDPOINT_ENV]: 'http://collector:4318',
        [OTEL_SERVICE_NAME_ENV]: 'env-server',
        [OTEL_TRACES_SAMPLE_RATE_ENV]: '0.25',
      },
      client
    );
    expect(result).toEqual({ enabled: true });
    expect(client.config()).toMatchObject({
      endpoint: 'http://collector:4318',
      serviceName: 'env-server',
      tracesSampleRate: 0.25,
    });
  });
});

describe('traffic marker exclusion (cd-stage11-slo-error-budget)', () => {
  it('classifies smoke, load and pentest traffic markers', () => {
    expect(
      classifyTrafficMarker({
        headers: { 'x-smoke-prod': 'true' },
      })
    ).toBe('smoke');
    expect(
      classifyTrafficMarker({
        headers: { 'user-agent': 'project-one-smoke-prod/1.0' },
      })
    ).toBe('smoke');
    expect(classifyTrafficMarker({ headers: { 'x-load-test': 'true' } })).toBe(
      'load'
    );
    expect(classifyTrafficMarker({ headers: { 'x-pentest': 'true' } })).toBe(
      'pentest'
    );
    expect(
      classifyTrafficMarker({
        headers: {
          'x-smoke-prod': 'false',
          'user-agent': 'Mozilla/5.0 project-one-smoke-prod/1.0',
        },
      })
    ).toBe('user');
    expect(classifyTrafficMarker({ headers: {} })).toBe('user');
  });

  it('middleware exports traffic.marker for marked requests', async () => {
    const fetchImpl = fetchMock();
    let finish: (() => void) | undefined;
    const client = createTelemetryClient({
      fetchImpl,
      logger: silentLogger(),
      now: () => new Date('2026-12-21T12:00:00Z'),
      random: () => 0,
    });
    client.init({ endpoint: 'http://collector:4318' });
    const req = {
      method: 'GET',
      path: '/health',
      headers: { 'x-smoke-prod': 'true' },
    } as unknown as Request;
    const res = {
      statusCode: 200,
      once: vi.fn((event: string, callback: () => void) => {
        if (event === 'finish') finish = callback;
      }),
    } as unknown as Response;
    const next = vi.fn() as NextFunction;

    client.middleware(req, res, next);
    finish?.();
    await new Promise((resolve) => setTimeout(resolve, 0));

    const metricCall = fetchImpl.mock.calls.find((call) =>
      String(call[0]).endsWith('/v1/metrics')
    );
    expect(metricCall).toBeDefined();
    expect(JSON.stringify(bodyOf(metricCall!))).toContain('traffic.marker');
    expect(JSON.stringify(bodyOf(metricCall!))).toContain('smoke');
  });
});
