import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the Providers
// page before refactoring it (refactor-react-modules, task 21).

const mocks = vi.hoisted(() => ({
  triggerProviders: vi.fn(),
  updateProviderById: vi.fn(),
  createProvider: vi.fn(),
  deleteProviderById: vi.fn(),
}));

vi.mock('@/api/providersAPI', () => ({
  useLazyGetAllProvidersQuery: () => [
    mocks.triggerProviders,
    { data: { data: [] }, isLoading: false, isFetching: false },
  ],
  useUpdateProviderByIdMutation: () => [
    mocks.updateProviderById,
    { isLoading: false },
  ],
  useCreateProviderMutation: () => [mocks.createProvider, { isLoading: false }],
  useDeleteProviderByIdMutation: () => [
    mocks.deleteProviderById,
    { isLoading: false },
  ],
}));

vi.mock('../components/ProvidersDialog', () => ({
  ProvidersDialog: (props) =>
    // eslint-disable-next-line react/prop-types
    props.openDialog ? <div role="dialog" /> : null,
}));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

import i18n from '@/config/i18n';

import Providers from './Providers';

describe('Providers page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta de proveedores al montar con página 1 y limit 20', async () => {
    render(
      <MemoryRouter>
        <Providers />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mocks.triggerProviders).toHaveBeenCalledWith({
        page: 1,
        limit: 20,
      });
    });
  });

  it('abre el diálogo de alta al pulsar "Add"', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Providers />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /^add/i }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
