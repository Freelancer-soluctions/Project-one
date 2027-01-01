import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the Clients page
// before refactoring it (refactor-react-modules, task 7).

const mocks = vi.hoisted(() => ({
  triggerClients: vi.fn(),
  updateClientById: vi.fn(),
  createClient: vi.fn(),
  deleteClientById: vi.fn(),
}));

vi.mock('@/api/clientsApi', () => ({
  useLazyGetAllClientsQuery: () => [
    mocks.triggerClients,
    { data: { data: [] }, isLoading: false, isFetching: false },
  ],
  useUpdateClientByIdMutation: () => [
    mocks.updateClientById,
    { isLoading: false },
  ],
  useCreateClientMutation: () => [mocks.createClient, { isLoading: false }],
  useDeleteClientByIdMutation: () => [
    mocks.deleteClientById,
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

import Clients from './Clients';

const renderPage = () =>
  render(
    <MemoryRouter>
      <Clients />
    </MemoryRouter>
  );

describe('Clients page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta de clientes al montar con página 1 y limit 20', async () => {
    renderPage();

    await waitFor(() => {
      expect(mocks.triggerClients).toHaveBeenCalledWith({
        page: 1,
        limit: 20,
      });
    });
  });

  it('abre el diálogo de alta con el título "Add client" al pulsar "Add"', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: /^add/i }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Add client');
  });
});
