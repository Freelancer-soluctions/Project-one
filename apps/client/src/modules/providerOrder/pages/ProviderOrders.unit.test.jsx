import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the ProviderOrders
// page before refactoring it (refactor-react-modules, task 20).

const mocks = vi.hoisted(() => ({
  triggerOrders: vi.fn(),
  updateById: vi.fn(),
  createOrder: vi.fn(),
  deleteById: vi.fn(),
  convert: vi.fn(),
}));

vi.mock('../api/providerOrderApi', () => ({
  useLazyGetAllProviderOrdersQuery: () => [
    mocks.triggerOrders,
    {
      data: { data: { dataList: [], total: 0 } },
      isLoading: false,
      isFetching: false,
    },
  ],
  useUpdateProviderOrderByIdMutation: () => [
    mocks.updateById,
    { isLoading: false },
  ],
  useCreateProviderOrderMutation: () => [
    mocks.createOrder,
    { isLoading: false },
  ],
  useDeleteProviderOrderByIdMutation: () => [
    mocks.deleteById,
    { isLoading: false },
  ],
  useConvertProviderOrderToPurchaseMutation: () => [
    mocks.convert,
    { isLoading: false },
  ],
}));

vi.mock('../components/ProviderOrdersDialog', () => ({
  ProviderOrdersDialog: (props) =>
    // eslint-disable-next-line react/prop-types
    props.openDialog ? <div role="dialog" /> : null,
}));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

import i18n from '@/config/i18n';

import ProviderOrders from './ProviderOrders';

describe('ProviderOrders page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta de órdenes al montar con página 1 y limit 20', async () => {
    render(
      <MemoryRouter>
        <ProviderOrders />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mocks.triggerOrders).toHaveBeenCalledWith({ page: 1, limit: 20 });
    });
  });

  it('abre el diálogo de alta al pulsar "Add"', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ProviderOrders />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /^add/i }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
