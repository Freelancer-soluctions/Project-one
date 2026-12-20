import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_POLL_INTERVAL_MS,
  createFlagProviderFromEnv,
  createLaunchDarklyProvider,
  createLiveFeatureFlags,
  createUnleashProvider,
  initFeatureFlagsFromEnv,
  normalizeFallbackPolicies,
  parseFallbackPolicies,
  parseLaunchDarklySnapshot,
  parseUnleashSnapshot,
  type FlagProvider,
} from './feature-flags.js';

function silentLogger() {
  return { info: vi.fn(), warn: vi.fn() };
}

function ldFlag(on: boolean, fallthroughValue: unknown, variation = 0) {
  return {
    on,
    variations: [{ value: fallthroughValue }],
    fallthrough: { variation },
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('parseLaunchDarklySnapshot (unit)', () => {
  it('evalúa solo flags on con fallthrough booleano true (fail-closed)', () => {
    const snapshot = parseLaunchDarklySnapshot({
      flags: {
        FEATURE_A: ldFlag(true, true),
        FEATURE_B: ldFlag(false, true),
        FEATURE_C: ldFlag(true, false),
        FEATURE_D: ldFlag(true, true, 5),
        FEATURE_E: ldFlag(true, 'true'),
        FEATURE_F: { on: true },
      },
    });
    expect(snapshot).toEqual({
      FEATURE_A: true,
      FEATURE_B: false,
      FEATURE_C: false,
      FEATURE_D: false,
      FEATURE_E: false,
      FEATURE_F: false,
    });
  });

  it('falla cerrado con payload inválido', () => {
    expect(parseLaunchDarklySnapshot(null)).toEqual({});
    expect(parseLaunchDarklySnapshot([])).toEqual({});
    expect(parseLaunchDarklySnapshot({ flags: [] })).toEqual({});
    expect(parseLaunchDarklySnapshot({ flags: 'bad' })).toEqual({});
  });
});

describe('parseUnleashSnapshot (unit)', () => {
  it('mapea features enabled booleanas y falla cerrado', () => {
    const snapshot = parseUnleashSnapshot({
      features: [
        { name: 'FEATURE_A', enabled: true },
        { name: 'FEATURE_B', enabled: false },
        { name: 'FEATURE_C', enabled: 'true' },
        { enabled: true },
        null,
      ],
    });
    expect(snapshot).toEqual({
      FEATURE_A: true,
      FEATURE_B: false,
      FEATURE_C: false,
    });
    expect(parseUnleashSnapshot(null)).toEqual({});
    expect(parseUnleashSnapshot({ features: 'bad' })).toEqual({});
  });
});

describe('LaunchDarkly / Unleash providers (unit)', () => {
  it('LaunchDarkly polling llama /sdk/latest-all con la SDK key', async () => {
    const calls: Array<{ url: string; init: unknown }> = [];
    const fetchImpl = (async (url: unknown, init?: unknown) => {
      calls.push({ url: String(url), init });
      return {
        ok: true,
        status: 200,
        json: async () => ({ flags: { FEATURE_A: ldFlag(true, true) } }),
      };
    }) as unknown as typeof fetch;
    const provider = createLaunchDarklyProvider({
      sdkKey: 'sdk-secret',
      baseUrl: 'https://sdk.example.test/',
      fetchImpl,
    });
    expect(provider.name).toBe('launchdarkly');
    const snapshot = await provider.loadSnapshot();
    expect(snapshot).toEqual({ FEATURE_A: true });
    expect(calls[0]!.url).toBe('https://sdk.example.test/sdk/latest-all');
    expect(
      (calls[0]!.init as { headers?: { Authorization?: string } })?.headers
        ?.Authorization
    ).toBe('sdk-secret');
  });

  it('LaunchDarkly falla cerrado sin SDK key o con HTTP no-2xx', async () => {
    const empty = createLaunchDarklyProvider({ sdkKey: '  ' });
    await expect(empty.loadSnapshot()).rejects.toThrow(/LAUNCHDARKLY_SDK_KEY/);

    const fetchImpl = (async () => ({
      ok: false,
      status: 503,
      json: async () => ({}),
    })) as unknown as typeof fetch;
    const provider = createLaunchDarklyProvider({
      sdkKey: 'sdk-secret',
      fetchImpl,
    });
    await expect(provider.loadSnapshot()).rejects.toThrow(/HTTP 503/);
  });

  it('Unleash client API llama /api/client/features con token opcional', async () => {
    const calls: Array<{ url: string; init: unknown }> = [];
    const fetchImpl = (async (url: unknown, init?: unknown) => {
      calls.push({ url: String(url), init });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          features: [{ name: 'FEATURE_A', enabled: true }],
        }),
      };
    }) as unknown as typeof fetch;
    const provider = createUnleashProvider({
      url: 'http://unleash.local/',
      apiToken: 'client-token',
      fetchImpl,
    });
    expect(provider.name).toBe('unleash');
    await expect(provider.loadSnapshot()).resolves.toEqual({ FEATURE_A: true });
    expect(calls[0]!.url).toBe('http://unleash.local/api/client/features');
    expect(
      (calls[0]!.init as { headers?: { Authorization?: string } })?.headers
        ?.Authorization
    ).toBe('client-token');

    const noToken = createUnleashProvider({
      url: 'http://unleash.local',
      fetchImpl,
    });
    await noToken.loadSnapshot();
    expect(
      (calls[1]!.init as { headers?: { Authorization?: string } })?.headers
        ?.Authorization
    ).toBeUndefined();
  });

  it('Unleash falla cerrado sin URL', async () => {
    const provider = createUnleashProvider({ url: '' });
    await expect(provider.loadSnapshot()).rejects.toThrow(/UNLEASH_URL/);
  });
});

describe('normalizeFallbackPolicies (unit)', () => {
  it('solo conserva modos válidos y descarta el resto (fail-closed)', () => {
    expect(
      normalizeFallbackPolicies({
        FEATURE_A: 'fail-open',
        FEATURE_B: 'cached-last-known-good',
        FEATURE_C: 'always-on',
        FEATURE_D: 1,
      })
    ).toEqual({
      FEATURE_A: 'fail-open',
      FEATURE_B: 'cached-last-known-good',
    });
    expect(parseFallbackPolicies('{broken')).toEqual({});
    expect(parseFallbackPolicies('{"FEATURE_A":"fail-open"}')).toEqual({
      FEATURE_A: 'fail-open',
    });
  });
});

describe('createLiveFeatureFlags (kill-switch sin redeploy)', () => {
  it('refresca el snapshot y aplica el toggle sin redeploy', async () => {
    let payload: Record<string, boolean> = { FEATURE_A: false };
    const provider: FlagProvider = {
      name: 'launchdarkly',
      loadSnapshot: async () => payload,
    };
    const logger = silentLogger();
    const flags = await createLiveFeatureFlags({
      provider,
      autoPoll: false,
      logger,
    });
    expect(flags.healthy).toBe(true);
    expect(flags.isEnabled('FEATURE_A')).toBe(false);
    expect(flags.lastUpdatedAt()).not.toBeNull();

    payload = { FEATURE_A: true };
    const result = await flags.refresh();
    expect(result).toEqual({ ok: true });
    expect(flags.isEnabled('FEATURE_A')).toBe(true);
    expect(flags.enabledFlags()).toEqual(['FEATURE_A']);

    payload = { FEATURE_A: false };
    await flags.refresh();
    expect(flags.isEnabled('FEATURE_A')).toBe(false);
  });

  it('si el proveedor falla: fail-closed por defecto, fail-open y cached-last-known-good', async () => {
    let payload: Record<string, boolean> = {
      FEATURE_DEFAULT: true,
      FEATURE_CRITICAL: true,
      FEATURE_CACHED: true,
    };
    let fail = false;
    const provider: FlagProvider = {
      name: 'launchdarkly',
      loadSnapshot: async () => {
        if (fail) throw new Error('provider unreachable');
        return payload;
      },
    };
    const logger = silentLogger();
    const flags = await createLiveFeatureFlags({
      provider,
      fallbackPolicies: {
        FEATURE_CRITICAL: 'fail-open',
        FEATURE_CACHED: 'cached-last-known-good',
      },
      autoPoll: false,
      logger,
    });
    expect(flags.isEnabled('FEATURE_DEFAULT')).toBe(true);
    expect(flags.isEnabled('FEATURE_CRITICAL')).toBe(true);
    expect(flags.isEnabled('FEATURE_CACHED')).toBe(true);

    fail = true;
    const failed = await flags.refresh();
    expect(failed).toEqual({ ok: false, error: 'provider unreachable' });
    expect(flags.healthy).toBe(false);
    expect(flags.isEnabled('FEATURE_DEFAULT')).toBe(false);
    expect(flags.isEnabled('FEATURE_CRITICAL')).toBe(true);
    expect(flags.isEnabled('FEATURE_CACHED')).toBe(true);
    expect(flags.enabledFlags()).toEqual([
      'FEATURE_CRITICAL',
      'FEATURE_CACHED',
    ]);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('applying fail-closed/fallback policies')
    );

    payload = {
      FEATURE_DEFAULT: false,
      FEATURE_CRITICAL: false,
      FEATURE_CACHED: false,
    };
    fail = false;
    await flags.refresh();
    expect(flags.healthy).toBe(true);
    expect(flags.isEnabled('FEATURE_DEFAULT')).toBe(false);
    expect(flags.isEnabled('FEATURE_CRITICAL')).toBe(false);
    expect(flags.isEnabled('FEATURE_CACHED')).toBe(false);

    fail = true;
    await flags.refresh();
    expect(flags.isEnabled('FEATURE_DEFAULT')).toBe(false);
    expect(flags.isEnabled('FEATURE_CRITICAL')).toBe(true);
    expect(flags.isEnabled('FEATURE_CACHED')).toBe(false);
  });

  it('si el proveedor falla al arrancar: fail-closed, salvo fail-open', async () => {
    const provider: FlagProvider = {
      name: 'launchdarkly',
      loadSnapshot: async () => {
        throw new Error('down');
      },
    };
    const logger = silentLogger();
    const flags = await createLiveFeatureFlags({
      provider,
      fallbackPolicies: {
        FEATURE_CRITICAL: 'fail-open',
        FEATURE_CACHED: 'cached-last-known-good',
      },
      autoPoll: false,
      logger,
    });
    expect(flags.healthy).toBe(false);
    expect(flags.ready).toBe(false);
    expect(flags.isEnabled('FEATURE_UNKNOWN')).toBe(false);
    expect(flags.isEnabled('FEATURE_CRITICAL')).toBe(true);
    expect(flags.isEnabled('FEATURE_CACHED')).toBe(false);
    expect(flags.enabledFlags()).toEqual(['FEATURE_CRITICAL']);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('fail-closed/fallback')
    );
  });

  it('sondea cada pollIntervalMs y stop() detiene el polling', async () => {
    vi.useFakeTimers();
    let payload: Record<string, boolean> = { FEATURE_A: false };
    const loadSnapshot = vi.fn(async () => payload);
    const flags = await createLiveFeatureFlags({
      provider: { name: 'launchdarkly', loadSnapshot },
      pollIntervalMs: 1000,
      logger: silentLogger(),
    });
    expect(flags.isEnabled('FEATURE_A')).toBe(false);
    payload = { FEATURE_A: true };
    await vi.advanceTimersByTimeAsync(1000);
    expect(flags.isEnabled('FEATURE_A')).toBe(true);
    expect(loadSnapshot).toHaveBeenCalledTimes(2);

    flags.stop();
    payload = { FEATURE_A: false };
    await vi.advanceTimersByTimeAsync(5000);
    expect(flags.isEnabled('FEATURE_A')).toBe(true);
    expect(loadSnapshot).toHaveBeenCalledTimes(2);
  });

  it('usa DEFAULT_POLL_INTERVAL_MS de 30 s', () => {
    expect(DEFAULT_POLL_INTERVAL_MS).toBe(30000);
  });
});

describe('createFlagProviderFromEnv / initFeatureFlagsFromEnv (unit)', () => {
  it('selecciona proveedor por FEATURE_FLAG_PROVIDER y devuelve undefined si falta', () => {
    expect(createFlagProviderFromEnv({})).toBeUndefined();
    expect(
      createFlagProviderFromEnv({ FEATURE_FLAG_PROVIDER: 'nope' })
    ).toBeUndefined();
    expect(
      createFlagProviderFromEnv({
        FEATURE_FLAG_PROVIDER: 'launchdarkly',
        LAUNCHDARKLY_SDK_KEY: 'k',
      })?.name
    ).toBe('launchdarkly');
    expect(
      createFlagProviderFromEnv({
        FEATURE_FLAG_PROVIDER: 'unleash',
        UNLEASH_URL: 'http://u',
      })?.name
    ).toBe('unleash');
  });

  it('sin FEATURE_FLAG_PROVIDER usa el snapshot FEATURE_FLAGS (Stage 6)', async () => {
    const flags = await initFeatureFlagsFromEnv({
      env: { FEATURE_FLAGS: '{"FEATURE_A":true}' },
      logger: silentLogger(),
    });
    expect(flags.provider).toBe('env');
    expect(flags.ready).toBe(true);
    expect(flags.isEnabled('FEATURE_A')).toBe(true);
  });

  it('con LaunchDarkly usa polling live + fallback policies del entorno', async () => {
    const calls: Array<{ url: string; init: unknown }> = [];
    const fetchImpl = (async (url: unknown, init?: unknown) => {
      calls.push({ url: String(url), init });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          flags: {
            FEATURE_CRITICAL: ldFlag(true, true),
            FEATURE_OFF: ldFlag(false, true),
          },
        }),
      };
    }) as unknown as typeof fetch;
    const flags = await initFeatureFlagsFromEnv({
      env: {
        FEATURE_FLAG_PROVIDER: 'launchdarkly',
        LAUNCHDARKLY_SDK_KEY: 'sdk-key',
        FEATURE_FLAG_FALLBACK_POLICIES: '{"FEATURE_CRITICAL":"fail-open"}',
        FEATURE_FLAG_POLL_INTERVAL_MS: '15000',
      },
      fetchImpl,
      autoPoll: false,
      logger: silentLogger(),
    });
    expect(flags.provider).toBe('launchdarkly');
    expect(flags.ready).toBe(true);
    expect(flags.isEnabled('FEATURE_CRITICAL')).toBe(true);
    expect(flags.isEnabled('FEATURE_OFF')).toBe(false);
    expect(calls[0]!.url).toContain('/sdk/latest-all');
    expect(
      (calls[0]!.init as { headers?: { Authorization?: string } })?.headers
        ?.Authorization
    ).toBe('sdk-key');
    if ('stop' in flags && typeof flags.stop === 'function') flags.stop();
  });

  it('con Unleash usa el client API', async () => {
    const calls: Array<{ url: string; init: unknown }> = [];
    const fetchImpl = (async (url: unknown, init?: unknown) => {
      calls.push({ url: String(url), init });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          features: [{ name: 'FEATURE_U', enabled: true }],
        }),
      };
    }) as unknown as typeof fetch;
    const flags = await initFeatureFlagsFromEnv({
      env: {
        FEATURE_FLAG_PROVIDER: 'unleash',
        UNLEASH_URL: 'http://unleash.local',
        UNLEASH_API_TOKEN: 'token',
      },
      fetchImpl,
      autoPoll: false,
      logger: silentLogger(),
    });
    expect(flags.provider).toBe('unleash');
    expect(flags.isEnabled('FEATURE_U')).toBe(true);
    expect(calls[0]!.url).toBe('http://unleash.local/api/client/features');
    expect(
      (calls[0]!.init as { headers?: { Authorization?: string } })?.headers
        ?.Authorization
    ).toBe('token');
  });

  it('proveedor desconocido avisa y cae al snapshot por entorno', async () => {
    const logger = silentLogger();
    const flags = await initFeatureFlagsFromEnv({
      env: {
        FEATURE_FLAG_PROVIDER: 'mystery',
        FEATURE_FLAGS: '{"FEATURE_A":true}',
      },
      logger,
    });
    expect(flags.provider).toBe('env');
    expect(flags.isEnabled('FEATURE_A')).toBe(true);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('unknown FEATURE_FLAG_PROVIDER=mystery')
    );
  });

  it('sin SDK key falla cerrado al arrancar (nunca lanza)', async () => {
    const logger = silentLogger();
    const flags = await initFeatureFlagsFromEnv({
      env: { FEATURE_FLAG_PROVIDER: 'launchdarkly' },
      autoPoll: false,
      logger,
    });
    expect(flags.provider).toBe('launchdarkly');
    expect(flags.ready).toBe(false);
    expect(flags.isEnabled('FEATURE_ANY')).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('fail-closed/fallback')
    );
  });
});
