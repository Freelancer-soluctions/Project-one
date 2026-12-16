import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Response } from 'express';
import { createReadyHandler } from './ready-handler.js';

function fakeResponse() {
  const status = vi.fn();
  const json = vi.fn();
  status.mockReturnValue({ json } as unknown as Response);
  return { status, json } as unknown as Response & {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
  };
}

async function invoke(
  handler: ReturnType<typeof createReadyHandler>
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const res = fakeResponse();
  const statusSpy = vi.spyOn(res, 'status');
  const jsonSpy = vi.spyOn(res, 'json');
  await handler({} as never, res, vi.fn() as never);
  return {
    statusCode: statusSpy.mock.calls[0]?.[0] as number,
    body: jsonSpy.mock.calls[0]?.[0] as Record<string, unknown>,
  };
}

describe('createReadyHandler (unit)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('200 con body limitado cuando no hay pendientes', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T00:00:00.000Z'));

    const { statusCode, body } = await invoke(
      createReadyHandler(async () => [{ pending: 0 }])
    );

    expect(statusCode).toBe(200);
    expect(body).toEqual({
      status: 'ready',
      timestamp: '2026-12-12T00:00:00.000Z',
    });
  });

  it('503 con migraciones pendientes', async () => {
    const { statusCode, body } = await invoke(
      createReadyHandler(async () => [{ pending: 2 }])
    );

    expect(statusCode).toBe(503);
    expect(body['status']).toBe('not_ready');
  });

  it('503 si la query falla y el detalle va al logger, no al body', async () => {
    const logger = { warn: vi.fn() };

    const { statusCode, body } = await invoke(
      createReadyHandler(async () => {
        throw new Error('table "_prisma_migrations" does not exist');
      }, logger)
    );

    expect(statusCode).toBe(503);
    expect(JSON.stringify(body)).not.toContain('_prisma_migrations');
    expect(logger.warn).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringContaining('does not exist')
    );
  });

  it('503 si la query supera el timeout (1 s)', async () => {
    vi.useFakeTimers();
    const pending = invoke(createReadyHandler(() => new Promise(() => {})));
    await vi.advanceTimersByTimeAsync(1000);
    await expect(pending).resolves.toMatchObject({ statusCode: 503 });
  });
});
