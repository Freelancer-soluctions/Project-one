import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';

vi.mock('./service.js', () => ({
  getSettingsById: vi.fn(),
  createOrUpdateSettingsLanguage: vi.fn(),
  createOrUpdateSettingsDisplay: vi.fn(),
  getSettingsRecordById: vi.fn(),
  patchSettingsById: vi.fn(),
}));

import * as settingsService from './service.js';
import {
  getSettingsById,
  createOrUpdateSettingsLanguage,
  createOrUpdateSettingsDisplay,
} from './controller.js';
import { ROLESCODES } from '../../utils/constants/enums.js';

const mockedGetById = vi.mocked(settingsService.getSettingsById);
const mockedLang = vi.mocked(settingsService.createOrUpdateSettingsLanguage);
const mockedDisplay = vi.mocked(settingsService.createOrUpdateSettingsDisplay);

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

describe('settings controller – ownership (unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedGetById.mockResolvedValue({ id: 3, userId: 1 } as never);
    mockedLang.mockResolvedValue({ id: 3, userId: 1 } as never);
    mockedDisplay.mockResolvedValue({ id: 3, userId: 1 } as never);
  });

  describe('GET /settings/:id (path carries the userId)', () => {
    it('lets a user read their own settings', async () => {
      const req = {
        params: { id: '1' },
        userId: 1,
        userRole: ROLESCODES.USER,
      } as unknown as Request;
      const res = makeRes();

      await getSettingsById(
        req,
        res as unknown as Response,
        (() => {}) as never
      );

      expect(res.statusCode).toBe(200);
      expect(mockedGetById).toHaveBeenCalledExactlyOnceWith(1);
    });

    it('returns 403 when a USER tries to read another user settings', async () => {
      const req = {
        params: { id: '2' },
        userId: 1,
        userRole: ROLESCODES.USER,
      } as unknown as Request;
      const res = makeRes();

      await getSettingsById(
        req,
        res as unknown as Response,
        (() => {}) as never
      );

      expect(res.statusCode).toBe(403);
      expect(mockedGetById).not.toHaveBeenCalled();
    });

    it('returns 403 when a MANAGER tries to read another user settings', async () => {
      const req = {
        params: { id: '2' },
        userId: 1,
        userRole: ROLESCODES.MANAGER,
      } as unknown as Request;
      const res = makeRes();

      await getSettingsById(
        req,
        res as unknown as Response,
        (() => {}) as never
      );

      expect(res.statusCode).toBe(403);
      expect(mockedGetById).not.toHaveBeenCalled();
    });

    it('lets an ADMIN read another user settings', async () => {
      const req = {
        params: { id: '2' },
        userId: 1,
        userRole: ROLESCODES.ADMIN,
      } as unknown as Request;
      const res = makeRes();

      await getSettingsById(
        req,
        res as unknown as Response,
        (() => {}) as never
      );

      expect(res.statusCode).toBe(200);
      expect(mockedGetById).toHaveBeenCalledExactlyOnceWith(2);
    });
  });

  describe('POST /settings/language and /settings/display', () => {
    it('always passes the token userId to the language service', async () => {
      const body = { id: 99, language: 'en' };
      const req = {
        body,
        userId: 7,
        userRole: ROLESCODES.USER,
      } as unknown as Request;
      const res = makeRes();

      await createOrUpdateSettingsLanguage(
        req,
        res as unknown as Response,
        (() => {}) as never
      );

      expect(mockedLang).toHaveBeenCalledExactlyOnceWith(body, 7);
      expect(res.statusCode).toBe(200);
    });

    it('always passes the token userId to the display service', async () => {
      const body = {
        id: 99,
        displayOptions: { displayEvents: true, displayNotes: false },
      };
      const req = {
        body,
        userId: 7,
        userRole: ROLESCODES.USER,
      } as unknown as Request;
      const res = makeRes();

      await createOrUpdateSettingsDisplay(
        req,
        res as unknown as Response,
        (() => {}) as never
      );

      expect(mockedDisplay).toHaveBeenCalledExactlyOnceWith(body, 7);
      expect(res.statusCode).toBe(200);
    });
  });
});
