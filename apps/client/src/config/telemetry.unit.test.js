import { describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_SERVICE_NAME,
  DEFAULT_TRACES_SAMPLE_RATE,
  OTEL_ENDPOINT_ENV,
  OTEL_SERVICE_NAME_ENV,
  OTEL_TRACES_SAMPLE_RATE_ENV,
  createTelemetryClient,
  initTelemetryFromEnv,
  normalizeEndpoint,
  parseSampleRate,
  parseTelemetryConfig,
  sanitizePath,
} from './telemetry';

function silentLogger() {
  return { info: vi.fn(), warn: vi.fn() };
}

function fetchMock() {
  return vi.fn().mockResolvedValue({ ok: true });
}

function bodyOf(call) {
  return JSON.parse(String(call[1]?.body));
}

describe('parseSampleRate (unit)', () => {
  it('acepta valores en [0,1] y cae al default si son inválidos', () => {
    expect(parseSampleRate(0.25)).toBe(0.25);
    expect(parseSampleRate('0.5')).toBe(0.5);
    expect(parseSampleRate(0)).toBe(0);
    expect(parseSampleRate('1')).toBe(1);
    expect(parseSampleRate(undefined)).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate('')).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate('nope')).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate(-1)).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate(2)).toBe(DEFAULT_TRACES_SAMPLE_RATE);
  });
});

describe('normalizeEndpoint / sanitizePath (unit)', () => {
  it('normaliza endpoints http(s) y rechaza inválidos/secretos', () => {
    expect(normalizeEndpoint('http://collector:4318/')).toBe(
      'http://collector:4318'
    );
    expect(normalizeEndpoint(' https://otlp.example.com/otlp ')).toBe(
      'https://otlp.example.com/otlp'
    );
    expect(normalizeEndpoint(undefined)).toBeNull();
    expect(normalizeEndpoint('ftp://collector:4318')).toBeNull();
    expect(normalizeEndpoint('http://user:pass@collector:4318')).toBeNull();
    expect(normalizeEndpoint('http://collector:4318?token=1')).toBeNull();
  });

  it('deja solo el path sin query string ni hash', () => {
    expect(sanitizePath('/orders?token=secret#x')).toBe('/orders');
    expect(sanitizePath('https://app.example.com/home?x=1')).toBe('/home');
    expect(sanitizePath(undefined)).toBe('/');
  });
});

describe('parseTelemetryConfig (unit)', () => {
  it('sin endpoint es fail-closed', () => {
    const config = parseTelemetryConfig({});
    expect(config.enabled).toBe(false);
    expect(config.endpoint).toBe('');
    expect(config.serviceName).toBe(DEFAULT_SERVICE_NAME);
  });

  it('con endpoint válido habilita y toma env público', () => {
    const config = parseTelemetryConfig({
      [OTEL_ENDPOINT_ENV]: 'http://collector:4318/',
      [OTEL_SERVICE_NAME_ENV]: 'web-test',
      [OTEL_TRACES_SAMPLE_RATE_ENV]: '0.5',
    });
    expect(config).toMatchObject({
      enabled: true,
      endpoint: 'http://collector:4318',
      serviceName: 'web-test',
      tracesSampleRate: 0.5,
    });
  });
});

describe('createTelemetryClient (unit)', () => {
  it('sin endpoint es no-op y nunca lanza', async () => {
    const fetchImpl = fetchMock();
    const logger = silentLogger();
    const client = createTelemetryClient({ fetchImpl, logger });

    expect(client.init({})).toEqual({
      enabled: false,
      reason: 'missing-endpoint',
    });
    expect(client.isEnabled()).toBe(false);
    await expect(client.recordPageLoad({ path: '/home' })).resolves.toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('no-op'));
  });

  it('con endpoint exporta métricas + traza OTLP por fetch sin PII', async () => {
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
        serviceName: 'web-test',
        tracesSampleRate: 1,
      })
    ).toEqual({ enabled: true });

    const ok = await client.recordPageLoad({
      path: '/orders?token=secret',
      durationMs: 42,
      statusCode: 200,
    });

    expect(ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const urls = fetchImpl.mock.calls.map((call) => call[0]);
    expect(urls).toContain('http://collector:4318/v1/metrics');
    expect(urls).toContain('http://collector:4318/v1/traces');
    const traceCall = fetchImpl.mock.calls.find((call) =>
      call[0].endsWith('/v1/traces')
    );
    const traceText = JSON.stringify(bodyOf(traceCall));
    expect(traceText).toContain('web-test');
    expect(traceText).toContain('/orders');
    expect(traceText).not.toContain('token=secret');
    const metricCall = fetchImpl.mock.calls.find((call) =>
      call[0].endsWith('/v1/metrics')
    );
    expect(JSON.stringify(bodyOf(metricCall))).toContain('web.page.load');
    expect(metricCall[1]).toMatchObject({
      method: 'POST',
      keepalive: true,
      headers: { 'content-type': 'application/json' },
    });
  });

  it('usa sendBeacon cuando está disponible', async () => {
    const sendBeacon = vi.fn().mockReturnValue(true);
    const fetchImpl = fetchMock();
    const client = createTelemetryClient({
      fetchImpl,
      sendBeacon,
      logger: silentLogger(),
      random: () => 0,
    });
    client.init({
      endpoint: 'http://collector:4318',
      tracesSampleRate: 0,
    });

    await expect(
      client.recordPageLoad({ path: '/home', durationMs: 10 })
    ).resolves.toBe(true);
    expect(sendBeacon).toHaveBeenCalledTimes(1);
    expect(sendBeacon.mock.calls[0][0]).toBe(
      'http://collector:4318/v1/metrics'
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('sampling 0 exporta métricas pero no trazas', async () => {
    const fetchImpl = fetchMock();
    const client = createTelemetryClient({
      fetchImpl,
      logger: silentLogger(),
      random: () => 0,
    });
    client.init({ endpoint: 'http://collector:4318', tracesSampleRate: 0 });

    await client.recordPageLoad({ path: '/home' });

    expect(fetchImpl.mock.calls.map((call) => call[0])).toEqual([
      'http://collector:4318/v1/metrics',
    ]);
  });

  it('un export fallido se loguea y no lanza', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error('network down'));
    const logger = silentLogger();
    const client = createTelemetryClient({ fetchImpl, logger });
    client.init({
      endpoint: 'http://collector:4318',
      tracesSampleRate: 1,
    });

    await expect(client.recordPageLoad({ path: '/home' })).resolves.toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('Telemetry export failed')
    );
  });

  it('initTelemetryFromEnv inyecta endpoint/servicio/sampling', () => {
    const client = createTelemetryClient({
      fetchImpl: fetchMock(),
      logger: silentLogger(),
    });
    const result = initTelemetryFromEnv(
      {
        [OTEL_ENDPOINT_ENV]: 'http://collector:4318',
        [OTEL_SERVICE_NAME_ENV]: 'env-web',
        [OTEL_TRACES_SAMPLE_RATE_ENV]: '0.25',
      },
      client
    );
    expect(result).toEqual({ enabled: true });
    expect(client.config()).toMatchObject({
      endpoint: 'http://collector:4318',
      serviceName: 'env-web',
      tracesSampleRate: 0.25,
    });
  });
});
