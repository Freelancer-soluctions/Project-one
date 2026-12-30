import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the ClientOrder page
// before refactoring it (refactor-react-modules, task 6).

const mocks = vi.hoisted(() => ({
  triggerClientOrder: vi.fn(),
  updateClientOrderById: vi.fn(),
  createClientOrder: vi.fn(),
  deleteClientOrderById: vi.fn(),
  convertClientOrderToSale: vi.fn(),
}));

vi.mock('../api/clientOrderApi', () => ({
  useLazyGetAllClientOrderQuery: () => [
    mocks.triggerClientOrder,
    { data: { data: [] }, isLoading: false, isFetching: false },
  ],
  useUpdateClientOrderByIdMutation: () => [
    mocks.updateClientOrderById,
    { isLoading: false },
  ],
  useCreateClientOrderMutation: () => [
    mocks.createClientOrder,
    { isLoading: false },
  ],
  useDeleteClientOrderByIdMutation: () => [
    mocks.deleteClientOrderById,
    { isLoading: false },
  ],
  useConvertClientOrderToSaleMutation: () => [
    mocks.convertClientOrderToSale,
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

import ClientOrder from './ClientOrder';

const renderPage = () =>
  render(
    <MemoryRouter>
      <ClientOrder />
    </MemoryRouter>
  );

describe('ClientOrder page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta de pedidos de cliente al montar con página 1 y limit 20', async () => {
    renderPage();

    await waitFor(() => {
      expect(mocks.triggerClientOrder).toHaveBeenCalledWith({
        page: 1,
        limit: 20,
      });
    });
  });

  it('abre el diálogo al pulsar "Add"', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: /^add/i }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
