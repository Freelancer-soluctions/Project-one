import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/api/authAPI', () => ({
  SignInApi: vi.fn(),
  RefreshTokenApi: vi.fn(),
}));
vi.mock('@/api/settingsAPI', () => ({
  GetSettingsByUserIdFetch: vi.fn(),
  SaveLanguage: vi.fn(),
  SaveDisplaySettings: vi.fn(),
}));

import authReducer, { updateAuthData, logout } from '@/redux/authSlice';
import settingsReducer, {
  getSettingsByUserIdFetch,
  saveSettingLanguageFetch,
  saveSettingDisplayFetch,
} from '@/redux/settingsSlice';

describe('authSlice reducer properties', () => {
  it('logout resets auth state and clears the access token', async () => {
    await fc.assert(
      fc.asyncProperty(fc.anything(), (payload) => {
        const afterUpdate = authReducer(undefined, updateAuthData(payload));
        sessionStorage.setItem('accessToken', 'token-value');
        const afterLogout = authReducer(afterUpdate, logout());
        expect(afterLogout.user).toBeNull();
        expect(afterLogout.isAuth).toBe(false);
        expect(afterLogout.isError).toBe(false);
        expect(afterLogout.errorMessage).toBe('');
        expect(sessionStorage.getItem('accessToken')).toBeNull();
      })
    );
  });

  it('updateAuthData sets user to payload', async () => {
    await fc.assert(
      fc.asyncProperty(fc.record({ id: fc.integer() }), (p) => {
        const state = authReducer(undefined, updateAuthData(p));
        expect(state.user).toEqual(p);
        expect(state.isAuth).toBe(false);
        expect(state.isError).toBe(false);
      })
    );
  });
});

describe('settingsSlice reducer properties', () => {
  const thunks = [
    ['getSettingsByUserIdFetch', getSettingsByUserIdFetch],
    ['saveSettingLanguageFetch', saveSettingLanguageFetch],
    ['saveSettingDisplayFetch', saveSettingDisplayFetch],
  ];

  it('initial state has isError false', () => {
    const state = settingsReducer(undefined, { type: '@@INIT' });
    expect(state.isError).toBe(false);
    expect(state.isLoading).toBe(false);
    expect(state.errorMessage).toBe('');
  });

  it('pending actions set loading true and clear previous errors', async () => {
    for (const [, thunk] of thunks) {
      await fc.assert(
        fc.asyncProperty(fc.string({ maxLength: 20 }), (previousError) => {
          const before = {
            ...settingsReducer(undefined, { type: '@@INIT' }),
            isError: true,
            errorMessage: previousError,
          };
          const action = thunk.pending('request-id', undefined);
          const state = settingsReducer(before, action);
          expect(state.isLoading).toBe(true);
          expect(state.isError).toBe(false);
          expect(state.errorMessage).toBe(previousError);
        })
      );
    }
  });

  it('rejected actions set error state and expose the error message', async () => {
    for (const [, thunk] of thunks) {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 1, maxLength: 80 }),
          (message) => {
            const before = {
              ...settingsReducer(undefined, { type: '@@INIT' }),
              isLoading: true,
            };
            const action = thunk.rejected(
              new Error(message),
              'request-id',
              undefined
            );
            const state = settingsReducer(before, action);
            expect(state.isLoading).toBe(false);
            expect(state.isError).toBe(true);
            expect(state.errorMessage).toBe(message);
          }
        )
      );
    }
  });

  it('fulfilled actions clear loading/error and update userSettings when present', async () => {
    const payloadArb = fc.record({
      id: fc.integer(),
      language: fc.constantFrom('es', 'en'),
    });

    await fc.assert(
      fc.asyncProperty(payloadArb, (payload) => {
        const initial = {
          ...settingsReducer(undefined, { type: '@@INIT' }),
          isLoading: true,
          isError: true,
          errorMessage: 'stale',
        };
        const fetched = settingsReducer(
          initial,
          getSettingsByUserIdFetch.fulfilled(payload, 'request-id')
        );
        expect(fetched.isLoading).toBe(false);
        expect(fetched.isError).toBe(false);
        expect(fetched.dataSettings.userSettings).toEqual(payload);

        const savedLanguage = settingsReducer(
          initial,
          saveSettingLanguageFetch.fulfilled(payload, 'request-id')
        );
        expect(savedLanguage.isLoading).toBe(false);
        expect(savedLanguage.isError).toBe(false);
        expect(savedLanguage.dataSettings.userSettings).toBeNull();

        const withSettings = {
          ...initial,
          dataSettings: { userSettings: { id: 1, language: 'es' } },
        };
        const updatedLanguage = settingsReducer(
          withSettings,
          saveSettingLanguageFetch.fulfilled(payload, 'request-id')
        );
        expect(updatedLanguage.dataSettings.userSettings).toEqual(payload);

        const updatedDisplay = settingsReducer(
          withSettings,
          saveSettingDisplayFetch.fulfilled(payload, 'request-id')
        );
        expect(updatedDisplay.dataSettings.userSettings).toEqual(payload);
      })
    );
  });
});
