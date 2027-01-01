import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  triggerMovements: vi.fn(),
  updateInventoryMovementById: vi.fn(),
  createInventoryMovement: vi.fn(),
  deleteInventoryMovementById: vi.fn(),
}));

vi.mock('../api/inventoryMovementAPI', () => ({
  useLazyGetAllInventoryMovementsQuery: () => [
    mocks.triggerMovements,
    { data: { data: [] }, isLoading: false, isFetching: false },
  ],
  useUpdateInventoryMovementByIdMutation: () => [
    mocks.updateInventoryMovementById,
    { isLoading: false },
  ],
  useCreateInventoryMovementMutation: () => [
    mocks.createInventoryMovement,
    { isLoading: false },
  ],
  useDeleteInventoryMovementByIdMutation: () => [
    mocks.deleteInventoryMovementById,
    { isLoading: false },
  ],
}));

// Catálogos de productos y almacenes: sin red en el test de caracterización.
vi.mock('@/api/productsAPI', () => ({
  useGetAllProductsFiltersQuery: () => ({
    data: { data: [] },
    isLoading: false,
    isFetching: false,
  }),
}));

vi.mock('@/api/warehouseAPI', () => ({
  useGetAllWarehousesFiltersQuery: () => ({
    data: { data: [] },
    isLoading: false,
    isFetching: false,
  }),
}));

// Radix needs ResizeObserver in jsdom.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

import i18n from '@/config/i18n';

import InventoryMovement from './InventoryMovement';

const renderPage = () =>
  render(
    <MemoryRouter>
      <InventoryMovement />
    </MemoryRouter>
  );

describe('InventoryMovement page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta de movimientos al montar con página 1 y limit 20', async () => {
    renderPage();

    await waitFor(() => {
      expect(mocks.triggerMovements).toHaveBeenCalledWith({
        page: 1,
        limit: 20,
      });
    });
  });

  it('abre el diálogo de alta al pulsar "Add"', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: /^add/i }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
