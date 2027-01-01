import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the Products page
// before refactoring it (refactor-react-modules, task 19).

const mocks = vi.hoisted(() => ({
  triggerProducts: vi.fn(),
}));

vi.mock('@/api/productsAPI', () => ({
  useLazyGetAllProductsQuery: () => [
    mocks.triggerProducts,
    { data: { data: [] }, isLoading: false, isFetching: false },
  ],
  useGetAllProductsStatusQuery: () => ({
    data: { data: [] },
    isLoading: false,
    isFetching: false,
  }),
  useGetAllProductCategoriesQuery: () => ({
    data: { data: [] },
    isLoading: false,
    isFetching: false,
  }),
}));

vi.mock('@/api/providersAPI', () => ({
  useGetAllProvidersFiltersQuery: () => ({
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

import Products from './Products';

describe('Products page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta de productos al montar con página 1 y limit 20', async () => {
    render(
      <MemoryRouter>
        <Products />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mocks.triggerProducts).toHaveBeenCalledWith({
        page: 1,
        limit: 20,
      });
    });
  });

  it('renderiza el botón de alta del formulario de filtros', () => {
    render(
      <MemoryRouter>
        <Products />
      </MemoryRouter>
    );

    expect(screen.getByRole('button', { name: /^add/i })).toBeInTheDocument();
  });
});
