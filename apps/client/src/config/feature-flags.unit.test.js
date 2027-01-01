import { describe, expect, it, vi } from 'vitest';

import {
  ALL_FLAGS_OFF,
  createFlagClient,
  featureFlags,
  initFeatureFlags,
  parseFlagSnapshot,
} from './feature-flags';

function silentLogger() {
  return { info: vi.fn(), warn: vi.fn() };
}

describe('parseFlagSnapshot (unit)', () => {
  it('devuelve todo OFF cuando no hay snapshot', () => {
    expect(parseFlagSnapshot(undefined)).toBe(ALL_FLAGS_OFF);
    expect(parseFlagSnapshot(null)).toBe(ALL_FLAGS_OFF);
    expect(parseFlagSnapshot(42)).toBe(ALL_FLAGS_OFF);
    expect(parseFlagSnapshot('')).toBe(ALL_FLAGS_OFF);
    expect(parseFlagSnapshot('   ')).toBe(ALL_FLAGS_OFF);
  });

  it('falla cerrado con JSON inválido o que no es un objeto', () => {
    expect(parseFlagSnapshot('{')).toBe(ALL_FLAGS_OFF);
    expect(parseFlagSnapshot('null')).toBe(ALL_FLAGS_OFF);
    expect(parseFlagSnapshot('[]')).toBe(ALL_FLAGS_OFF);
    expect(parseFlagSnapshot('"FEATURE_X"')).toBe(ALL_FLAGS_OFF);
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
    expect(Object.isFrozen(snapshot)).toBe(true);
  });
});

describe('createFlagClient (unit)', () => {
  it('evalúa ON y OFF; cualquier nombre desconocido es OFF', () => {
    const flags = createFlagClient({ FEATURE_ON: true, FEATURE_OFF: false });

    expect(flags.isEnabled('FEATURE_ON')).toBe(true);
    expect(flags.isEnabled('FEATURE_OFF')).toBe(false);
    expect(flags.isEnabled('FEATURE_UNKNOWN')).toBe(false);
    expect(flags.enabledFlags()).toEqual(['FEATURE_ON']);
    expect(flags.snapshot()).toEqual({ FEATURE_ON: true, FEATURE_OFF: false });
    expect(flags.provider).toBe('env');
    expect(flags.ready).toBe(true);
  });

  it('no se puede mutar el snapshot desde el cliente', () => {
    const source = { FEATURE_ON: true };
    const flags = createFlagClient(source, 'launchdarkly', false);
    source.FEATURE_ON = false;

    expect(flags.isEnabled('FEATURE_ON')).toBe(true);
    expect(Object.isFrozen(flags.snapshot())).toBe(true);
    expect(flags.provider).toBe('launchdarkly');
    expect(flags.ready).toBe(false);
  });
});

describe('initFeatureFlags (unit)', () => {
  it('sin snapshot arranca con todo OFF y avisa (nunca lanza)', () => {
    const logger = silentLogger();

    const flags = initFeatureFlags({ logger });

    expect(flags.ready).toBe(false);
    expect(flags.isEnabled('FEATURE_ANY')).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('VITE_FEATURE_FLAGS is not set')
    );
  });

  it('rechaza snapshots que no son string o están vacíos', () => {
    const logger = silentLogger();

    expect(initFeatureFlags({ raw: 42, logger }).ready).toBe(false);
    expect(initFeatureFlags({ raw: '  ', logger }).ready).toBe(false);
  });

  it('usa console como logger por defecto', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const flags = initFeatureFlags({ raw: '' });

    expect(flags.ready).toBe(false);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('VITE_FEATURE_FLAGS is not set')
    );
    warn.mockRestore();
  });

  it('con snapshot enciende solo los flags true', () => {
    const logger = silentLogger();

    const flags = initFeatureFlags({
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

  it('con JSON roto arranca con todo OFF sin lanzar', () => {
    const logger = silentLogger();

    const flags = initFeatureFlags({ raw: '{broken', logger });

    expect(flags.ready).toBe(true);
    expect(flags.enabledFlags()).toEqual([]);
  });

  it('la fachada delega en la instancia vigente', () => {
    const logger = silentLogger();

    initFeatureFlags({ raw: '{"FEATURE_LIVE":true}', logger });

    expect(featureFlags.isEnabled('FEATURE_LIVE')).toBe(true);
    expect(featureFlags.enabledFlags()).toEqual(['FEATURE_LIVE']);
    expect(featureFlags.snapshot()).toEqual({ FEATURE_LIVE: true });
    expect(featureFlags.provider).toBe('env');
    expect(featureFlags.ready).toBe(true);
  });

  it('antes de inicializar, la fachada responde todo OFF', async () => {
    vi.resetModules();
    const pristine = await import('./feature-flags');

    expect(pristine.featureFlags.ready).toBe(false);
    expect(pristine.featureFlags.isEnabled('FEATURE_LIVE')).toBe(false);
    expect(pristine.featureFlags.enabledFlags()).toEqual([]);
    expect(pristine.featureFlags.snapshot()).toEqual({});
  });
});
