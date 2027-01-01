import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the Users page
// before refactoring it (refactor-react-modules, task 27).

const mocks = vi.hoisted(() => ({
  getAllUsers: vi.fn(),
}));

vi.mock('@/api/usersApi', () => ({
  useLazyGetAllUsersQuery: () => [
    mocks.getAllUsers,
    { data: { data: [] }, isLoading: false, isFetching: false },
  ],
  useGetAllUsersStatusQuery: () => ({
    data: { data: [] },
    isLoading: false,
    isFetching: false,
  }),
  useGetAllUsersRolQuery: () => ({
    data: { data: [] },
    isLoading: false,
    isFetching: false,
  }),
}));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

import i18n from '@/config/i18n';

import Users from './Users';

describe('Users page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta de usuarios al montar con página 1 y limit 20', async () => {
    render(
      <MemoryRouter>
        <Users />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mocks.getAllUsers).toHaveBeenCalledWith({ page: 1, limit: 20 });
    });
  });

  it('renderiza el botón de búsqueda del formulario de filtros', () => {
    render(
      <MemoryRouter>
        <Users />
      </MemoryRouter>
    );

    expect(screen.getAllByRole('button').length).toBeGreaterThan(0);
  });
});
