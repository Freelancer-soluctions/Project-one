import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the Purchase
// page before refactoring it (refactor-react-modules, task 22).

const mocks = vi.hoisted(() => ({
  triggerPurchases: vi.fn(),
  updatePurchaseById: vi.fn(),
  updatePurchaseStatus: vi.fn(),
  createPurchase: vi.fn(),
  deletePurchaseById: vi.fn(),
  deletePurchaseDetailById: vi.fn(),
}));

vi.mock('../api/purchaseAPI', () => ({
  useLazyGetAllPurchasesQuery: () => [
    mocks.triggerPurchases,
    { data: { data: [] }, isLoading: false, isFetching: false },
  ],
  useUpdatePurchaseByIdMutation: () => [
    mocks.updatePurchaseById,
    { isLoading: false },
  ],
  useUpdatePurchaseStatusMutation: () => [
    mocks.updatePurchaseStatus,
    { isLoading: false },
  ],
  useCreatePurchaseMutation: () => [mocks.createPurchase, { isLoading: false }],
  useDeletePurchaseByIdMutation: () => [
    mocks.deletePurchaseById,
    { isLoading: false },
  ],
  useDeletePurchaseDetailByIdMutation: () => [
    mocks.deletePurchaseDetailById,
    { isLoading: false },
  ],
}));

vi.mock('@/api/productsAPI', () => ({
  useGetAllProductsFiltersQuery: () => ({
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

vi.mock('../components/PurchaseDialog', () => ({
  PurchaseDialog: (props) =>
    // eslint-disable-next-line react/prop-types
    props.openDialog ? <div role="dialog" /> : null,
}));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

import i18n from '@/config/i18n';

import Purchase from './Purchase';

describe('Purchase page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta de compras al montar con página 1 y limit 20', async () => {
    render(
      <MemoryRouter>
        <Purchase />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mocks.triggerPurchases).toHaveBeenCalledWith({
        page: 1,
        limit: 20,
      });
    });
  });

  it('abre el diálogo de alta al pulsar "Add"', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Purchase />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /^add/i }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
