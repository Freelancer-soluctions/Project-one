import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, vi } from 'vitest';

import {
  ALLOWED_USER_META_KEYS,
  DEFAULT_APP_NAME,
  MODE_FARO,
  MODE_OWN_ENDPOINT,
  RUM_METRICS,
  buildFaroCollectorUrl,
  buildRumPayload,
  createRumClient,
  initRumFromEnv,
  normalizeEndpoint,
  parseRumConfig,
  sanitizeMetric,
  sanitizePath,
  sanitizeUserMeta,
} from './rum';

function silentLogger() {
  return { info: vi.fn(), warn: vi.fn() };
}

function fetchMock() {
  return vi.fn().mockResolvedValue({ ok: true });
}

function fakeWebVitals() {
  const handlers = {};
  return {
    handlers,
    impl: {
      onCLS: vi.fn((cb) => {
        handlers.CLS = cb;
      }),
      onINP: vi.fn((cb) => {
        handlers.INP = cb;
      }),
      onLCP: vi.fn((cb) => {
        handlers.LCP = cb;
      }),
      onFCP: vi.fn((cb) => {
        handlers.FCP = cb;
      }),
      onTTFB: vi.fn((cb) => {
        handlers.TTFB = cb;
      }),
    },
  };
}

const SIGNAL = {
  name: 'LCP',
  value: 1800,
  rating: 'good',
  navigationType: 'navigate',
};

const FARO_ENV = {
  VITE_FRONTEND_ENABLED: 'true',
  VITE_FARO_ENDPOINT: 'https://faro.example.com',
};

describe('parseRumConfig (tasks 1.2, 1.3, 1.4)', () => {
  it('uses Grafana Faro as default and appends /collect', () => {
    const config = parseRumConfig({
      ...FARO_ENV,
      VITE_RUM_ENDPOINT: 'https://rum.example.com/ingest',
      VITE_RUM_APP_NAME: 'my-app',
    });
    expect(config).toMatchObject({
      enabled: true,
      skipped: false,
      mode: MODE_FARO,
      endpoint: 'https://faro.example.com/collect',
      appName: 'my-app',
      consent: false,
      noPII: true,
      noCookies: true,
    });
  });

  it('does not duplicate /collect and normalizes trailing slash', () => {
    expect(buildFaroCollectorUrl('https://faro.example.com/collect')).toBe(
      'https://faro.example.com/collect'
    );
    expect(buildFaroCollectorUrl('https://faro.example.com/')).toBe(
      'https://faro.example.com/collect'
    );
    expect(buildFaroCollectorUrl('https://faro.example.com/base/')).toBe(
      'https://faro.example.com/base/collect'
    );
  });

  it('falls back to the own endpoint when Faro endpoint is absent', () => {
    const config = parseRumConfig({
      VITE_FRONTEND_ENABLED: 'true',
      VITE_RUM_ENDPOINT: 'https://rum.example.com/ingest/',
    });
    expect(config).toMatchObject({
      enabled: true,
      mode: MODE_OWN_ENDPOINT,
      endpoint: 'https://rum.example.com/ingest',
    });
  });

  it('is fail-closed without frontend or without a valid endpoint', () => {
    const disabled = parseRumConfig({
      VITE_FRONTEND_ENABLED: 'false',
      VITE_FARO_ENDPOINT: 'https://faro.example.com',
    });
    expect(disabled).toMatchObject({
      enabled: false,
      skipped: true,
      reason: 'frontend-disabled',
    });
    expect(parseRumConfig({}).skipped).toBe(true);
    expect(parseRumConfig({ VITE_FRONTEND_ENABLED: '1' }).skipped).toBe(true);

    const missing = parseRumConfig({ VITE_FRONTEND_ENABLED: 'true' });
    expect(missing).toMatchObject({
      enabled: false,
      skipped: false,
      reason: 'missing-endpoint',
    });
  });

  it('rejects invalid endpoints and credentials/query in URLs', () => {
    expect(normalizeEndpoint('ftp://faro.example.com')).toBeNull();
    expect(normalizeEndpoint('https://user:pass@faro.example.com')).toBeNull();
    expect(normalizeEndpoint('https://faro.example.com?token=x')).toBeNull();
    expect(normalizeEndpoint('not-a-url')).toBeNull();
    expect(normalizeEndpoint('')).toBeNull();
    for (const bad of [
      'ftp://faro.example.com',
      'https://user:pass@faro.example.com',
      'https://faro.example.com?token=x',
    ]) {
      expect(
        parseRumConfig({
          VITE_FRONTEND_ENABLED: 'true',
          VITE_FARO_ENDPOINT: bad,
        })
      ).toMatchObject({ enabled: false, reason: 'missing-endpoint' });
    }
  });

  it('parses explicit consent and defaults it to false', () => {
    expect(parseRumConfig(FARO_ENV).consent).toBe(false);
    expect(
      parseRumConfig({ ...FARO_ENV, VITE_RUM_CONSENT: 'true' }).consent
    ).toBe(true);
    expect(
      parseRumConfig({ ...FARO_ENV, VITE_RUM_CONSENT: true }).consent
    ).toBe(true);
    expect(parseRumConfig({ ...FARO_ENV, VITE_RUM_APP_NAME: '' }).appName).toBe(
      DEFAULT_APP_NAME
    );
  });
});

describe('privacy helpers (task 1.3)', () => {
  it('sanitizes paths, metrics and user meta', () => {
    expect(sanitizePath('/orders?email=a@b.com#x')).toBe('/orders');
    expect(sanitizePath('')).toBe('/');
    expect(sanitizePath('https://app.example.com/a?x=1')).toBe('/a');
    expect(sanitizeMetric(SIGNAL)).toEqual({
      name: 'LCP',
      value: 1800,
      rating: 'good',
      navigationType: 'navigate',
    });
    expect(sanitizeMetric({ name: 'NOPE', value: 1 })).toBeNull();
    expect(sanitizeMetric({ name: 'CLS', value: NaN })).toBeNull();
    expect(sanitizeMetric({ name: 'CLS', value: -1 })).toBeNull();
    expect(sanitizeMetric(null)).toBeNull();
    expect(
      sanitizeMetric({
        name: 'CLS',
        value: 0.1,
        rating: 'weird',
        navigationType: 'bad type<script>',
      })
    ).toEqual({
      name: 'CLS',
      value: 0.1,
      rating: 'unknown',
      navigationType: 'unknown',
    });

    expect(sanitizeUserMeta({ role: 'admin' }, false)).toEqual({});
    expect(
      sanitizeUserMeta(
        {
          role: 'admin',
          plan: 'pro',
          email: 'user@example.com',
          userName: 'Alice',
          userId: 'u1',
          unknown: 'x',
        },
        true
      )
    ).toEqual({ role: 'admin', plan: 'pro' });
  });

  it('builds payloads without PII or query strings for both modes', () => {
    const faro = parseRumConfig(FARO_ENV);
    const faroPayload = buildRumPayload({
      config: faro,
      metric: sanitizeMetric(SIGNAL),
      path: '/home?email=user@example.com',
      timestamp: 1700000000000,
    });
    expect(faroPayload.meta.app.name).toBe('project-one-web');
    expect(faroPayload.meta.page.url).toBe('/home');
    expect(faroPayload.meta.user).toBeUndefined();
    expect(faroPayload.measurements).toEqual([
      { type: 'web-vitals', values: { LCP: 1800 } },
    ]);
    expect(JSON.stringify(faroPayload)).not.toMatch(/email|example\.com/);

    const own = parseRumConfig({
      VITE_FRONTEND_ENABLED: 'true',
      VITE_RUM_ENDPOINT: 'https://rum.example.com/ingest',
    });
    const ownPayload = buildRumPayload({
      config: own,
      metric: sanitizeMetric(SIGNAL),
      path: '/home',
      timestamp: 1700000000000,
    });
    expect(ownPayload).toEqual({
      metric: 'LCP',
      value: 1800,
      rating: 'good',
      navigationType: 'navigate',
      path: '/home',
      timestamp: 1700000000000,
    });
  });
});

describe('RUM client (tasks 1.1, 1.2, 1.3, 1.4)', () => {
  it('registers all five Core Web Vitals and exports via fetch without cookies', async () => {
    const { impl, handlers } = fakeWebVitals();
    const fetchImpl = fetchMock();
    const logger = silentLogger();
    const client = createRumClient({
      webVitalsImpl: impl,
      fetchImpl,
      logger,
      now: () => new Date('2026-12-21T12:00:00Z'),
      location: { pathname: '/orders?email=user@example.com' },
    });
    const result = client.init(FARO_ENV);
    expect(result).toEqual({
      enabled: true,
      skipped: false,
      reason: 'enabled',
      mode: MODE_FARO,
    });
    for (const key of ['onCLS', 'onINP', 'onLCP', 'onFCP', 'onTTFB']) {
      expect(impl[key]).toHaveBeenCalledTimes(1);
    }
    expect(Object.keys(handlers).sort()).toEqual([...RUM_METRICS].sort());

    await client.recordMetric(SIGNAL);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://faro.example.com/collect');
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'omit',
      keepalive: true,
      headers: { 'content-type': 'application/json' },
    });
    const payload = JSON.parse(String(init.body));
    expect(payload.measurements[0].values).toHaveProperty('LCP', 1800);
    expect(payload.events[0].attributes.path).toBe('/orders');
    expect(JSON.stringify(payload)).not.toMatch(/email|example\.com/);
    expect(client.isEnabled()).toBe(true);
    expect(client.config()).toMatchObject({
      mode: MODE_FARO,
      noPII: true,
      noCookies: true,
    });
  });

  it('registers handlers and reports through the own endpoint fallback', async () => {
    const { impl, handlers } = fakeWebVitals();
    const fetchImpl = fetchMock();
    const client = createRumClient({
      webVitalsImpl: impl,
      fetchImpl,
      logger: silentLogger(),
      location: { pathname: '/home' },
    });
    const result = client.init({
      frontendEnabled: 'true',
      ownEndpoint: 'https://rum.example.com/ingest',
    });
    expect(result.mode).toBe(MODE_OWN_ENDPOINT);
    handlers.INP(SIGNAL);
    await Promise.resolve();
    await Promise.resolve();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toBe('https://rum.example.com/ingest');
    const payload = JSON.parse(String(fetchImpl.mock.calls[0][1].body));
    expect(payload.metric).toBe('LCP');
  });

  it('ignores invalid metrics and never throws when export fails', async () => {
    const { impl } = fakeWebVitals();
    const fetchImpl = vi.fn().mockRejectedValue(new Error('network down'));
    const logger = silentLogger();
    const client = createRumClient({
      webVitalsImpl: impl,
      fetchImpl,
      logger,
      location: { pathname: '/' },
    });
    client.init(FARO_ENV);
    expect(await client.recordMetric({ name: 'BAD', value: 1 })).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalled();
    expect(await client.recordMetric(SIGNAL)).toBe(false);
    expect(logger.warn.mock.calls.some(([m]) => /export failed/.test(m))).toBe(
      true
    );
  });

  it('catches init failures from the web-vitals implementation', () => {
    const logger = silentLogger();
    const client = createRumClient({
      webVitalsImpl: {
        onCLS: () => {
          throw new Error('boom');
        },
      },
      fetchImpl: fetchMock(),
      logger,
    });
    expect(client.init(FARO_ENV)).toEqual({
      enabled: false,
      skipped: false,
      reason: 'init-failed',
    });
    expect(client.isEnabled()).toBe(false);
    expect(logger.warn).toHaveBeenCalled();
  });

  it('gates user meta behind explicit consent and an allowlist', async () => {
    const { impl } = fakeWebVitals();
    const fetchImpl = fetchMock();
    const client = createRumClient({
      webVitalsImpl: impl,
      fetchImpl,
      logger: silentLogger(),
      location: { pathname: '/' },
    });
    client.init(FARO_ENV);
    expect(client.setUserMeta({ role: 'admin' })).toEqual({
      accepted: false,
      reason: 'consent-required',
    });
    await client.recordMetric(SIGNAL);
    expect(JSON.parse(String(fetchImpl.mock.calls[0][1].body)).meta.user).toBe(
      undefined
    );

    fetchImpl.mockClear();
    client.init({ ...FARO_ENV, VITE_RUM_CONSENT: 'true' });
    const accepted = client.setUserMeta({
      role: 'admin',
      email: 'user@example.com',
      userName: 'Alice',
    });
    expect(accepted).toEqual({
      accepted: true,
      fields: ['role'],
      reason: 'accepted',
    });
    expect(ALLOWED_USER_META_KEYS).toContain('role');
    await client.recordMetric(SIGNAL);
    const payload = JSON.parse(String(fetchImpl.mock.calls[0][1].body));
    expect(payload.meta.user).toEqual({ attributes: { role: 'admin' } });
    expect(JSON.stringify(payload)).not.toMatch(/email|Alice/);
  });

  it('does not access document.cookie in the RUM module', () => {
    const source = rumSource();
    expect(source).not.toMatch(/document\.cookie/);
    expect(source).toMatch(/from 'web-vitals'/);
    expect(source).toMatch(/credentials: 'omit'/);
  });
});

function rumSource() {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  return fs.readFileSync(path.join(dir, 'rum.js'), 'utf8');
}

describe('skip-path when Frontend is disabled (tasks 1.4, 1.6)', () => {
  it('skips RUM with FRONTEND_ENABLED=false/absent and sends nothing', async () => {
    for (const env of [
      {},
      {
        VITE_FRONTEND_ENABLED: 'false',
        VITE_FARO_ENDPOINT: 'https://faro.example.com',
      },
      {
        VITE_FRONTEND_ENABLED: '0',
        VITE_FARO_ENDPOINT: 'https://faro.example.com',
      },
    ]) {
      const { impl } = fakeWebVitals();
      const fetchImpl = fetchMock();
      const logger = silentLogger();
      const client = createRumClient({
        webVitalsImpl: impl,
        fetchImpl,
        logger,
        location: { pathname: '/' },
      });
      expect(client.init(env)).toEqual({
        enabled: false,
        skipped: true,
        reason: 'frontend-disabled',
      });
      expect(impl.onLCP).not.toHaveBeenCalled();
      expect(impl.onCLS).not.toHaveBeenCalled();
      expect(await client.recordMetric(SIGNAL)).toBe(false);
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(logger.info.mock.calls[0][0]).toMatch(/skipped/i);
      expect(client.setUserMeta({ role: 'admin' })).toEqual({
        accepted: false,
        reason: 'disabled',
      });
    }
  });

  it('initRumFromEnv wires the env and stays fail-closed without endpoint', () => {
    const { impl } = fakeWebVitals();
    const client = createRumClient({
      webVitalsImpl: impl,
      fetchImpl: fetchMock(),
      logger: silentLogger(),
    });
    expect(initRumFromEnv({ VITE_FRONTEND_ENABLED: 'true' }, client)).toEqual({
      enabled: false,
      skipped: false,
      reason: 'missing-endpoint',
    });
    expect(initRumFromEnv(FARO_ENV, client)).toMatchObject({
      enabled: true,
      mode: MODE_FARO,
    });
  });
});
