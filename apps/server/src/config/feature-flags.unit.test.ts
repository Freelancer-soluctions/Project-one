import { describe, expect, it, vi } from 'vitest';
import {
  ALL_FLAGS_OFF,
  createFlagEvaluator,
  initFeatureFlags,
  parseFlagSnapshot,
  type FlagProvider,
} from './feature-flags.js';

function silentLogger() {
  return { info: vi.fn(), warn: vi.fn() };
}

describe('parseFlagSnapshot (unit)', () => {
  it('devuelve todo OFF cuando no hay snapshot', () => {
    expect(parseFlagSnapshot(undefined)).toBe(ALL_FLAGS_OFF);
    expect(parseFlagSnapshot(null)).toBe(ALL_FLAGS_OFF);
    expect(parseFlagSnapshot('')).toBe(ALL_FLAGS_OFF);
    expect(parseFlagSnapshot('   ')).toBe(ALL_FLAGS_OFF);
  });

  it('falla cerrado con JSON inválido o que no es un objeto', () => {
    expect(parseFlagSnapshot('{')).toBe(ALL_FLAGS_OFF);
    expect(parseFlagSnapshot('null')).toBe(ALL_FLAGS_OFF);
    expect(parseFlagSnapshot('[]')).toBe(ALL_FLAGS_OFF);
    expect(parseFlagSnapshot('"FEATURE_X"')).toBe(ALL_FLAGS_OFF);
    expect(parseFlagSnapshot('42')).toBe(ALL_FLAGS_OFF);
  });

  it('solo acepta booleanos: no coacciona strings, números ni null', () => {
    const snapshot = parseFlagSnapshot(
      JSON.stringify({
        FEATURE_ON: true,
        FEATURE_OFF: false,
        FEATURE_STRING: 'true',
        FEATURE_NUMBER: 1,
        FEATURE_NULL: null,
      })
    );

    expect(snapshot).toEqual({ FEATURE_ON: true, FEATURE_OFF: false });
  });

  it('devuelve un snapshot congelado', () => {
    const snapshot = parseFlagSnapshot('{"FEATURE_X":true}');

    expect(Object.isFrozen(snapshot)).toBe(true);
  });
});

describe('createFlagEvaluator (unit)', () => {
  it('evalúa ON y OFF; cualquier nombre desconocido es OFF', () => {
    const flags = createFlagEvaluator({ FEATURE_ON: true, FEATURE_OFF: false });

    expect(flags.isEnabled('FEATURE_ON')).toBe(true);
    expect(flags.isEnabled('FEATURE_OFF')).toBe(false);
    expect(flags.isEnabled('FEATURE_UNKNOWN')).toBe(false);
    expect(flags.provider).toBe('env');
    expect(flags.ready).toBe(true);
    expect(flags.enabledFlags()).toEqual(['FEATURE_ON']);
    expect(flags.snapshot()).toEqual({ FEATURE_ON: true, FEATURE_OFF: false });
  });

  it('no se puede mutar el snapshot desde el evaluador', () => {
    const source = { FEATURE_ON: true };
    const flags = createFlagEvaluator(source);
    source.FEATURE_ON = false;

    expect(flags.isEnabled('FEATURE_ON')).toBe(true);
    expect(Object.isFrozen(flags.snapshot())).toBe(true);
  });

  it('mantiene los metadatos de proveedor y ready', () => {
    const flags = createFlagEvaluator(ALL_FLAGS_OFF, 'launchdarkly', false);

    expect(flags.provider).toBe('launchdarkly');
    expect(flags.ready).toBe(false);
    expect(flags.enabledFlags()).toEqual([]);
  });
});

describe('initFeatureFlags (unit)', () => {
  it('sin FEATURE_FLAGS arranca con todo OFF y avisa (nunca lanza)', async () => {
    const logger = silentLogger();

    const flags = await initFeatureFlags({ logger });

    expect(flags.ready).toBe(false);
    expect(flags.provider).toBe('env');
    expect(flags.isEnabled('FEATURE_ANY')).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('FEATURE_FLAGS is not set')
    );
  });

  it('con snapshot del entorno enciende solo los flags true', async () => {
    const logger = silentLogger();

    const flags = await initFeatureFlags({
      raw: '{"FEATURE_A":true,"FEATURE_B":false}',
      logger,
    });

    expect(flags.ready).toBe(true);
    expect(flags.isEnabled('FEATURE_A')).toBe(true);
    expect(flags.isEnabled('FEATURE_B')).toBe(false);
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining('flags=2 enabled=1')
    );
  });

  it('con JSON roto arranca con todo OFF sin lanzar', async () => {
    const logger = silentLogger();

    const flags = await initFeatureFlags({ raw: '{broken', logger });

    expect(flags.ready).toBe(true);
    expect(flags.enabledFlags()).toEqual([]);
  });

  it('usa el proveedor externo cuando resuelve', async () => {
    const logger = silentLogger();
    const provider: FlagProvider = {
      name: 'launchdarkly',
      loadSnapshot: async () => ({ FEATURE_A: true, FEATURE_B: 'nope' }),
    };

    const flags = await initFeatureFlags({ provider, logger });

    expect(flags.provider).toBe('launchdarkly');
    expect(flags.ready).toBe(true);
    expect(flags.isEnabled('FEATURE_A')).toBe(true);
    expect(flags.isEnabled('FEATURE_B')).toBe(false);
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining('provider=launchdarkly')
    );
  });

  it('falla cerrado si el proveedor lanza', async () => {
    const logger = silentLogger();
    const provider: FlagProvider = {
      name: 'unleash',
      loadSnapshot: async () => {
        throw new Error('unreachable');
      },
    };

    const flags = await initFeatureFlags({ provider, logger });

    expect(flags.ready).toBe(false);
    expect(flags.provider).toBe('unleash');
    expect(flags.enabledFlags()).toEqual([]);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining(
        'all flags default OFF (fail-closed): unreachable'
      )
    );
  });

  it('falla cerrado si el proveedor excede el timeout', async () => {
    const logger = silentLogger();
    const provider: FlagProvider = {
      name: 'slow',
      loadSnapshot: () => new Promise(() => {}),
    };

    const flags = await initFeatureFlags({ provider, timeoutMs: 5, logger });

    expect(flags.ready).toBe(false);
    expect(flags.enabledFlags()).toEqual([]);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('timeout 5ms')
    );
  });

  it('tolera rechazos que no son Error', async () => {
    const logger = silentLogger();
    const provider: FlagProvider = {
      name: 'weird',
      loadSnapshot: async () => {
        throw 'boom';
      },
    };

    const flags = await initFeatureFlags({ provider, logger });

    expect(flags.ready).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('boom'));
  });

  it('ignora respuestas del proveedor que no son objetos', async () => {
    const logger = silentLogger();
    const provider: FlagProvider = {
      name: 'array-provider',
      loadSnapshot: async () => ['FEATURE_A'],
    };

    const flags = await initFeatureFlags({ provider, logger });

    expect(flags.ready).toBe(true);
    expect(flags.enabledFlags()).toEqual([]);
  });
});
