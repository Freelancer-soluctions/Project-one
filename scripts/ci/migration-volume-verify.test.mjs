import { describe, expect, it } from 'vitest';
import {
  buildVolumeReport,
  captureLockWaits,
  DEFAULT_THRESHOLD_SEC,
  evaluateDuration,
  evaluateIntegrationSuite,
  evaluateMigrateStatus,
  evaluateSchemaDiff,
  LOCK_WAIT_JSON_QUERY,
  LOCK_WAIT_QUERY,
  summarizeLockWaits,
  withLockWaitSampling,
} from './migration-volume-verify.mjs';

describe('evaluateDuration', () => {
  it('pasa dentro del threshold (default 300 s)', () => {
    expect(DEFAULT_THRESHOLD_SEC).toBe(300);
    expect(evaluateDuration({ durationSec: 299, thresholdSec: 300 }).ok).toBe(
      true
    );
    expect(evaluateDuration({ durationSec: 300, thresholdSec: 300 }).ok).toBe(
      true
    );
  });

  it('falla al superar el threshold (test negativo)', () => {
    expect(evaluateDuration({ durationSec: 301, thresholdSec: 300 }).ok).toBe(
      false
    );
  });

  it('falla fail-closed con threshold o duración inválidos', () => {
    expect(evaluateDuration({ durationSec: 1, thresholdSec: 0 }).ok).toBe(
      false
    );
    expect(
      evaluateDuration({ durationSec: Number.NaN, thresholdSec: 300 }).ok
    ).toBe(false);
  });
});

describe('summarizeLockWaits', () => {
  it('resume máximo y número de bloqueos', () => {
    expect(
      summarizeLockWaits([
        { blocked_pid: 1, blocking_pid: 2, wait_seconds: '3.5' },
        { blocked_pid: 3, blocking_pid: 2, wait_seconds: 1 },
        { blocked_pid: 4, blocking_pid: 2, wait_seconds: 'oops' },
      ])
    ).toEqual({ blocks: 3, maxWaitSeconds: 3.5 });
  });

  it('sin filas devuelve ceros y la query filtra por Lock', () => {
    expect(summarizeLockWaits([])).toEqual({ blocks: 0, maxWaitSeconds: 0 });
    expect(LOCK_WAIT_QUERY).toContain("wait_event_type = 'Lock'");
    expect(LOCK_WAIT_QUERY).toContain('pg_locks');
  });

  it('pide la muestra como JSON (psql -tA imprime filas separadas por "|")', () => {
    expect(LOCK_WAIT_JSON_QUERY).toContain('json_agg');
    expect(LOCK_WAIT_JSON_QUERY).toContain("wait_event_type = 'Lock'");
    // La query interna no puede conservar su `;` dentro de la subconsulta.
    expect(LOCK_WAIT_JSON_QUERY).not.toMatch(/;\s*\)/);
  });
});

describe('evaluateSchemaDiff', () => {
  it('solo exit 0 pasa; exit 2 (diff) falla', () => {
    expect(evaluateSchemaDiff({ exitCode: 0 }).ok).toBe(true);
    expect(evaluateSchemaDiff({ exitCode: 2 }).detail).toContain('no vacío');
    expect(evaluateSchemaDiff({ exitCode: 2 }).ok).toBe(false);
    expect(evaluateSchemaDiff({ exitCode: 1 }).ok).toBe(false);
  });
});

describe('evaluateMigrateStatus / evaluateIntegrationSuite', () => {
  it('solo exit 0 pasa', () => {
    expect(evaluateMigrateStatus({ exitCode: 0 }).ok).toBe(true);
    expect(evaluateMigrateStatus({ exitCode: 1 }).ok).toBe(false);
    expect(evaluateIntegrationSuite({ exitCode: 0 }).ok).toBe(true);
    expect(evaluateIntegrationSuite({ exitCode: 1 }).ok).toBe(false);
  });
});

describe('buildVolumeReport', () => {
  it('pasa solo con todos los checks ok y conserva lockWaits', () => {
    const ok = buildVolumeReport({
      checks: [{ name: 'a', ok: true }],
      lockWaits: { blocks: 2, maxWaitSeconds: 4 },
      rows: 100,
    });
    expect(ok.passed).toBe(true);
    expect(ok.lockWaits).toEqual({ blocks: 2, maxWaitSeconds: 4 });
    expect(ok.rows).toBe(100);
  });

  it('falla y enumera los checks fallidos', () => {
    const report = buildVolumeReport({
      checks: [
        {
          name: 'duration',
          ok: false,
          detail: 'migrate deploy 400s (máx 300s)',
        },
        { name: 'schema-diff', ok: true },
      ],
    });
    expect(report.passed).toBe(false);
    expect(report.failed).toEqual(['duration: migrate deploy 400s (máx 300s)']);
  });
});

describe('withLockWaitSampling', () => {
  // Cede al macrotask queue: un microtask-loop impediría que el `task` con
  // timer avance (starvation).
  const yieldToEventLoop = () =>
    new Promise((resolve) => setTimeout(resolve, 1));

  it('muestrea MIENTRAS corre la migración', async () => {
    let calls = 0;
    const { result, samples } = await withLockWaitSampling({
      task: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return 0;
      },
      sample: async () => {
        calls += 1;
        return [{ wait_seconds: calls }];
      },
      sleep: yieldToEventLoop,
    });

    expect(result).toBe(0);
    expect(calls).toBeGreaterThan(0);
    expect(samples.length).toBe(calls);
    expect(summarizeLockWaits(samples).maxWaitSeconds).toBe(calls);
  });

  it('propaga el error de la migración y deja de muestrear', async () => {
    await expect(
      withLockWaitSampling({
        task: async () => {
          throw new Error('migrate failed');
        },
        sample: async () => [],
        sleep: yieldToEventLoop,
      })
    ).rejects.toThrow('migrate failed');
  });

  it('tolera muestras que fallan (DB en DDL)', async () => {
    let calls = 0;
    const { samples } = await withLockWaitSampling({
      task: () => 0,
      sample: async () => {
        calls += 1;
        if (calls === 1) throw new Error('psql: connection reset');
        return [];
      },
      sleep: yieldToEventLoop,
    });
    expect(samples).toEqual([]);
  });
});

describe('captureLockWaits', () => {
  it('parsea el JSON de psql', () => {
    expect(
      captureLockWaits({
        runSql: () => JSON.stringify([{ wait_seconds: '2' }]),
      })
    ).toEqual({ blocks: 1, maxWaitSeconds: 2 });
  });

  it('falla si la salida no es JSON', () => {
    expect(() => captureLockWaits({ runSql: () => 'not-json' })).toThrow(
      'JSON válido'
    );
  });
});
