import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the Employees page
// before refactoring it (refactor-react-modules, task 9).

const mocks = vi.hoisted(() => ({
  triggerEmployees: vi.fn(),
  updateEmployeeById: vi.fn(),
  createEmployee: vi.fn(),
  deleteEmployeeById: vi.fn(),
}));

// Every hook the page and its dialog/filters read from the module API.
const { idleQuery, idleMutation } = vi.hoisted(() => ({
  idleQuery: () => ({ data: undefined, isLoading: false, isFetching: false }),
  idleMutation: (fn) => () => [fn, { isLoading: false }],
}));

vi.mock('@/api/employeesApi', () => ({
  useLazyGetAllEmployeesQuery: () => [
    mocks.triggerEmployees,
    { data: { data: [] }, isLoading: false, isFetching: false },
  ],
  useLazyGetAllUsersQuery: () => [vi.fn(), idleQuery()],
  useUpdateEmployeeByIdMutation: idleMutation(mocks.updateEmployeeById),
  useCreateEmployeeMutation: idleMutation(mocks.createEmployee),
  useDeleteEmployeeByIdMutation: idleMutation(mocks.deleteEmployeeById),
  useCreateEmployeeUserAccountMutation: idleMutation(vi.fn()),
  useLinkEmployeeUserMutation: idleMutation(vi.fn()),
  useUnlinkEmployeeUserMutation: idleMutation(vi.fn()),
  useGetAllUsersRolQuery: idleQuery,
  useGetDepartmentOptionsQuery: idleQuery,
  useGetEmployeeAccountOptionsQuery: idleQuery,
  useGetPositionOptionsQuery: idleQuery,
}));

// Radix needs ResizeObserver in jsdom.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

import i18n from '@/config/i18n';

import Employees from './Employees';

const renderPage = () =>
  render(
    <MemoryRouter>
      <Employees />
    </MemoryRouter>
  );

describe('Employees page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta de empleados al montar con página 1 y limit 20', async () => {
    renderPage();

    await waitFor(() => {
      expect(mocks.triggerEmployees).toHaveBeenCalledWith({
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
