import * as fc from 'fast-check';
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

const displayKeys = [
  'displayEvents',
  'displayNotes',
  'displayNews',
  'displayProfile',
  'displayLanguage',
  'displayReports',
  'displayPayroll',
  'displayStock',
] as const;

const displayOptionsArb = fc
  .subarray([...displayKeys])
  .chain((keys) =>
    fc
      .array(fc.boolean(), { minLength: keys.length, maxLength: keys.length })
      .map((values) =>
        Object.fromEntries(keys.map((key, index) => [key, values[index]]))
      )
  );

describe('settings patch-display properties', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedPatchDao.mockResolvedValue({ id: 1 } as unknown as Awaited<
      ReturnType<typeof patchSettingsByIdDao>
    >);
  });

  it('flattens displayOptions and preserves language and remindersEnabled', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 100000 }),
        fc.option(fc.constantFrom('en', 'es'), { nil: undefined }),
        fc.option(displayOptionsArb, { nil: undefined }),
        fc.option(fc.boolean(), { nil: undefined }),
        async (settingsId, language, displayOptions, remindersEnabled) => {
          mockedPatchDao.mockClear();
          const input: Record<string, unknown> = {};
          if (language !== undefined) input.language = language;
          if (displayOptions !== undefined)
            input.displayOptions = displayOptions;
          if (remindersEnabled !== undefined) {
            input.remindersEnabled = remindersEnabled;
          }

          await patchSettingsById(
            settingsId,
            input as unknown as Parameters<typeof patchSettingsById>[1]
          );

          const call = mockedPatchDao.mock.calls[0];
          expect(call?.[0]).toBe(settingsId);
          const payload = (call?.[1] ?? {}) as Record<string, unknown>;
          const expected: Record<string, unknown> = {};
          if (language !== undefined) expected.language = language;
          if (displayOptions !== undefined) {
            Object.assign(expected, displayOptions);
          }
          if (remindersEnabled !== undefined) {
            expected.remindersEnabled = remindersEnabled;
          }
          expect(payload).toEqual(expected);
          expect(payload).not.toHaveProperty('displayOptions');
        }
      )
    );
  });

  it('remindersEnabled alone is forwarded without adding other keys', async () => {
    await fc.assert(
      fc.asyncProperty(fc.boolean(), async (remindersEnabled) => {
        mockedPatchDao.mockClear();
        await patchSettingsById(7, {
          remindersEnabled,
        } as unknown as Parameters<typeof patchSettingsById>[1]);
        const payload = mockedPatchDao.mock.calls[0]?.[1] as Record<
          string,
          unknown
        >;
        expect(payload).toEqual({ remindersEnabled });
        expect(payload).not.toHaveProperty('language');
        expect(payload).not.toHaveProperty('displayOptions');
      })
    );
  });
});
