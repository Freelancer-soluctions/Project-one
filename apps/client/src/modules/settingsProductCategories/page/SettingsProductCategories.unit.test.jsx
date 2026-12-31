import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the
// SettingsProductCategories page before refactoring it (task 25).

const mocks = vi.hoisted(() => ({
  getAllCategories: vi.fn(),
}));

vi.mock('../api/SettingsProductCategoriesAPI', () => ({
  useLazyGetAllCategoriesQuery: () => [
    mocks.getAllCategories,
    { data: { data: [] }, isLoading: false, isFetching: false },
  ],
}));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

import i18n from '@/config/i18n';

import { SettingsProductCategories } from './SettingsProductCategories';

describe('SettingsProductCategories page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta de categorías al montar con página 1 y limit 20', async () => {
    render(
      <MemoryRouter>
        <SettingsProductCategories />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mocks.getAllCategories).toHaveBeenCalledWith({
        page: 1,
        limit: 20,
      });
    });
  });

  it('renderiza el formulario de filtros y la tabla', () => {
    render(
      <MemoryRouter>
        <SettingsProductCategories />
      </MemoryRouter>
    );

    expect(screen.getAllByRole('button').length).toBeGreaterThan(0);
  });
});
