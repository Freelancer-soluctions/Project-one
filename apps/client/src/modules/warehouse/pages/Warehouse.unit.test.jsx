import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the Warehouse page
// before refactoring it (refactor-react-modules, task 28).

const mocks = vi.hoisted(() => ({
  triggerWarehouses: vi.fn(),
  updateWarehouseById: vi.fn(),
  createWarehouse: vi.fn(),
  deleteWarehouseById: vi.fn(),
}));

vi.mock('@/api/warehouseAPI', () => ({
  useLazyGetAllWarehousesQuery: () => [
    mocks.triggerWarehouses,
    { data: { data: [] }, isLoading: false, isFetching: false },
  ],
  useUpdateWarehouseByIdMutation: () => [
    mocks.updateWarehouseById,
    { isLoading: false },
  ],
  useCreateWarehouseMutation: () => [
    mocks.createWarehouse,
    { isLoading: false },
  ],
  useDeleteWarehouseByIdMutation: () => [
    mocks.deleteWarehouseById,
    { isLoading: false },
  ],
}));

// Radix needs ResizeObserver in jsdom.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

import i18n from '@/config/i18n';

import Warehouse from './Warehouse';

const renderPage = () =>
  render(
    <MemoryRouter>
      <Warehouse />
    </MemoryRouter>
  );

describe('Warehouse page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta de almacenes al montar con página 1 y limit 20', async () => {
    renderPage();

    await waitFor(() => {
      expect(mocks.triggerWarehouses).toHaveBeenCalledWith({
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
