import fc from 'fast-check';
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../../../src/modules/settings/dao.js', () => ({
  getSettingsById: vi.fn(),
  createOrUpdateSettingsLanguage: vi.fn(),
  createOrUpdateSettingsDisplay: vi.fn(),
  getAllProductCategories: vi.fn(),
  createProductCategory: vi.fn(),
  updateProductCategory: vi.fn(),
  deleteProductCategory: vi.fn(),
  patchSettingsById: vi.fn(),
}));

import { patchSettingsById as patchSettingsByIdDao } from '../../../src/modules/settings/dao.js';
import { patchSettingsById } from '../../../src/modules/settings/service.js';

const mockedPatchDao = vi.mocked(patchSettingsByIdDao);

describe('settings patch-display properties', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedPatchDao.mockResolvedValue({ id: 1 } as unknown as Awaited<
      ReturnType<typeof patchSettingsByIdDao>
    >);
  });

  it('flattens displayOptions and preserves language', async () => {
    const displayKeys = ['displayEvents', 'displayNotes', 'displayStock'];
    await fc.assert(
      fc.asyncProperty(
        fc.option(fc.constantFrom('en', 'es'), { nil: undefined }),
        fc.subarray(displayKeys),
        async (language, keys) => {
          const displayOptions = Object.fromEntries(keys.map((k) => [k, true]));
          await patchSettingsById(1, {
            language,
            displayOptions,
          } as unknown as Parameters<typeof patchSettingsById>[1]);
          const call =
            mockedPatchDao.mock.calls[mockedPatchDao.mock.calls.length - 1];
          const payload = (call?.[1] ?? {}) as Record<string, unknown>;
          expect(payload.language).toBe(language);
          for (const k of keys) expect(payload[k]).toBe(true);
          expect(payload.displayOptions).toBeUndefined();
          vi.clearAllMocks();
          mockedPatchDao.mockResolvedValue({ id: 1 } as unknown as Awaited<
            ReturnType<typeof patchSettingsByIdDao>
          >);
        }
      )
    );
  });
});
