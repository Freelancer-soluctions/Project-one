import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/modules/auth/api/authAPI', () => ({}));
vi.mock('@/modules/settings/api/settingsAPI', () => ({}));

import authReducer, {
  updateAuthData,
  logout,
} from '@/modules/auth/slice/authSlice';
import settingsReducer from '@/modules/settings/slice/settingsSlice';

describe('authSlice reducer properties', () => {
  it('logout resets auth state', () => {
    fc.assert(
      fc.property(fc.anything(), (payload) => {
        const afterUpdate = authReducer(undefined, updateAuthData(payload));
        const afterLogout = authReducer(afterUpdate, logout());
        expect(afterLogout.user).toBeNull();
        expect(afterLogout.isAuth).toBe(false);
        expect(afterLogout.isError).toBe(false);
        expect(afterLogout.errorMessage).toBe('');
      })
    );
  });

  it('updateAuthData sets user to payload', () => {
    fc.assert(
      fc.property(fc.record({ id: fc.integer() }), (p) => {
        const state = authReducer(undefined, updateAuthData(p));
        expect(state.user).toEqual(p);
      })
    );
  });
});

describe('settingsSlice reducer properties', () => {
  it('initial state has isError false', () => {
    const state = settingsReducer(undefined, { type: '@@INIT' });
    expect(state.isError).toBe(false);
  });
});
