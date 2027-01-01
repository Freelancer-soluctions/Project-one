import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the Permission
// page before refactoring it (refactor-react-modules, task 18).

const mocks = vi.hoisted(() => ({
  triggerPermissions: vi.fn(),
  updatePermissionById: vi.fn(),
  createPermission: vi.fn(),
  deletePermissionById: vi.fn(),
}));

vi.mock('../api/permissionApi', () => ({
  useLazyGetAllPermissionsQuery: () => [
    mocks.triggerPermissions,
    { data: { data: [] }, isLoading: false, isFetching: false },
  ],
  useUpdatePermissionByIdMutation: () => [
    mocks.updatePermissionById,
    { isLoading: false },
  ],
  useCreatePermissionMutation: () => [
    mocks.createPermission,
    { isLoading: false },
  ],
  useDeletePermissionByIdMutation: () => [
    mocks.deletePermissionById,
    { isLoading: false },
  ],
}));

vi.mock('@/api/employeesApi', () => ({
  useGetAllEmployeesFiltersQuery: () => ({
    data: { data: [] },
    isLoading: false,
    isFetching: false,
  }),
}));

vi.mock('@/api/vacationApi', () => ({
  useGetApprovalAccessQuery: () => ({
    data: { canApprovePermission: true },
  }),
}));

vi.mock('../components/PermissionDialog', () => ({
  PermissionDialog: (props) =>
    // eslint-disable-next-line react/prop-types
    props.openDialog ? <div role="dialog" /> : null,
}));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

import i18n from '@/config/i18n';

import Permission from './Permission';

const renderPage = () =>
  render(
    <MemoryRouter>
      <Permission />
    </MemoryRouter>
  );

describe('Permission page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta de permisos al montar con página 1 y limit 20', async () => {
    renderPage();

    await waitFor(() => {
      expect(mocks.triggerPermissions).toHaveBeenCalledWith({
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
