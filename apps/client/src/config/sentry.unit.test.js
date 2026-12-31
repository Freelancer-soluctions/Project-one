import { describe, expect, it, vi } from 'vitest';

import {
  createSentryClient,
  DEFAULT_TRACES_SAMPLE_RATE,
  parseSampleRate,
  requestPath,
  scrubEvent,
} from './sentry';

function fakeSdk(overrides = {}) {
  return { init: vi.fn(), ...overrides };
}

function silentLogger() {
  return { info: vi.fn(), warn: vi.fn() };
}

describe('parseSampleRate (unit)', () => {
  it('acepta números y strings dentro de [0,1]', () => {
    expect(parseSampleRate(0.25)).toBe(0.25);
    expect(parseSampleRate('0.5')).toBe(0.5);
    expect(parseSampleRate(0)).toBe(0);
    expect(parseSampleRate('1')).toBe(1);
  });

  it('cae al default con ausente, vacío, inválido o fuera de rango', () => {
    expect(parseSampleRate(undefined)).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate(null)).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate('')).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate('  ')).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate('nope')).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate(-0.1)).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate(1.1)).toBe(DEFAULT_TRACES_SAMPLE_RATE);
    expect(parseSampleRate(Number.NaN)).toBe(DEFAULT_TRACES_SAMPLE_RATE);
  });
});

describe('requestPath (unit)', () => {
  it('deja solo el path', () => {
    expect(requestPath('/api/v1/users?token=secret')).toBe('/api/v1/users');
    expect(requestPath('https://api.example.com/health?x=1')).toBe('/health');
    expect(requestPath(undefined)).toBe('');
  });

  it('tolera URLs no parseables', () => {
    expect(requestPath('http://[::1?x=1')).toBe('http://[::1');
  });
});

describe('scrubEvent (unit)', () => {
  it('conserva método/path y elimina PII', () => {
    const event = {
      message: 'boom',
      request: {
        method: 'GET',
        url: 'https://api.example.com/orders?token=abc',
        headers: { authorization: 'Bearer secret' },
        cookies: { session: '1' },
      },
      user: { id: '1', email: 'a@b.c' },
    };

    const scrubbed = scrubEvent(event);

    expect(scrubbed.request).toEqual({ method: 'GET', url: '/orders' });
    expect(scrubbed.user).toBeUndefined();
    expect(event.request.headers).toBeDefined();
  });

  it('omite method si no existe y tolera eventos sin request', () => {
    expect(scrubEvent({ request: { url: '/x?y=1' } }).request).toEqual({
      url: '/x',
    });
    expect(scrubEvent({ message: 'x' })).toEqual({ message: 'x' });
    expect(scrubEvent({ request: 'nope' })).toEqual({ request: 'nope' });
  });
});

describe('createSentryClient (unit)', () => {
  it('sin DSN es no-op', () => {
    const sdk = fakeSdk();
    const logger = silentLogger();
    const client = createSentryClient({ sdk, logger });

    expect(client.init()).toEqual({ enabled: false, reason: 'missing-dsn' });
    expect(client.isEnabled()).toBe(false);
    expect(sdk.init).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('no-op'));
  });

  it('con DSN inicializa con environment, release y sampling', () => {
    const sdk = fakeSdk();
    const client = createSentryClient({ sdk, logger: silentLogger() });

    expect(
      client.init({
        dsn: 'https://public@o1.ingest.sentry.io/1',
        environment: 'production',
        release: 'abc123',
        tracesSampleRate: '0.2',
      })
    ).toEqual({ enabled: true });
    expect(client.isEnabled()).toBe(true);
    expect(sdk.init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: 'https://public@o1.ingest.sentry.io/1',
        environment: 'production',
        release: 'abc123',
        tracesSampleRate: 0.2,
        beforeSend: scrubEvent,
      })
    );
  });

  it('no pasa environment/release vacíos', () => {
    const sdk = fakeSdk();
    const client = createSentryClient({ sdk, logger: silentLogger() });

    client.init({ dsn: 'https://public@o1.ingest.sentry.io/1' });

    const options = sdk.init.mock.calls[0][0];
    expect(options).not.toHaveProperty('environment');
    expect(options).not.toHaveProperty('release');
  });

  it('un init que lanza no bloquea el render', () => {
    const sdk = fakeSdk({
      init: vi.fn(() => {
        throw new Error('bad dsn');
      }),
    });
    const logger = silentLogger();
    const client = createSentryClient({ sdk, logger });

    expect(client.init({ dsn: 'bad' })).toEqual({
      enabled: false,
      reason: 'init-failed',
    });
    expect(client.isEnabled()).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('bad dsn')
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

  it('usa el SDK y logger por defecto cuando no se inyectan', () => {
    const client = createSentryClient();

    expect(client.isEnabled()).toBe(false);
  });
});
