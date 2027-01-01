import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';

vi.mock('./service.js', () => ({
  getSettingsRecordById: vi.fn(),
  patchSettingsById: vi.fn(),
}));

import * as settingsService from './service.js';
import { patchSettingsById } from './controller.js';

const mockedGetRecord = vi.mocked(settingsService.getSettingsRecordById);
const mockedPatch = vi.mocked(settingsService.patchSettingsById);

const makeRes = () => {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status: vi.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn((payload: unknown) => {
      res.body = payload;
      return res;
    }),
  };
  return res;
};

describe('settings controller – patchSettingsById ownership (unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedPatch.mockResolvedValue({ id: 9, userId: 1 } as never);
  });

  it('returns 403 when a user tries to patch another user settings', async () => {
    mockedGetRecord.mockResolvedValue({ id: 9, userId: 2 } as never);
    const req = {
      params: { id: '9' },
      body: { remindersEnabled: false },
      userId: 1,
      userRole: 'C02',
    } as unknown as Request;
    const res = makeRes();

    await patchSettingsById(
      req,
      res as unknown as Response,
      (() => {}) as never
    );

    expect(res.statusCode).toBe(403);
    expect(mockedPatch).not.toHaveBeenCalled();
  });

  it('lets an ADMIN patch another user settings', async () => {
    mockedGetRecord.mockResolvedValue({ id: 9, userId: 2 } as never);
    const req = {
      params: { id: '9' },
      body: { remindersEnabled: false },
      userId: 1,
      userRole: 'C01',
    } as unknown as Request;
    const res = makeRes();

    await patchSettingsById(
      req,
      res as unknown as Response,
      (() => {}) as never
    );

    expect(res.statusCode).toBe(200);
    expect(mockedPatch).toHaveBeenCalledWith(9, { remindersEnabled: false });
  });

  it('returns 404 when the settings row does not exist', async () => {
    mockedGetRecord.mockResolvedValue(null);
    const req = {
      params: { id: '9' },
      body: { remindersEnabled: false },
      userId: 1,
      userRole: 'C02',
    } as unknown as Request;
    const res = makeRes();

    await patchSettingsById(
      req,
      res as unknown as Response,
      (() => {}) as never
    );

    expect(res.statusCode).toBe(404);
    expect(mockedPatch).not.toHaveBeenCalled();
  });
});
