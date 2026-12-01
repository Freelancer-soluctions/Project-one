import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmployeesDialog } from './EmployeesDialog';

// Mocks hoisted: catálogos configurables y mutación de vínculo de cuenta.
const { linkEmployeeUserMock, positionOptionsMock, departmentOptionsMock } =
  vi.hoisted(() => ({
    linkEmployeeUserMock: vi.fn(() => ({
      unwrap: () => Promise.resolve({ id: 9 }),
    })),
    positionOptionsMock: vi.fn(),
    departmentOptionsMock: vi.fn(),
  }));

// Los selects cargan los catálogos desde RTK Query; aquí se sustituyen por
// fixtures para probar el cableado del diálogo sin red.
vi.mock('../api/employeesApi', () => ({
  useGetPositionOptionsQuery: () => positionOptionsMock(),
  useGetDepartmentOptionsQuery: () => departmentOptionsMock(),
  useGetEmployeeAccountOptionsQuery: () => ({
    data: {
      data: {
        users: [
          { id: 9, name: 'Existing User', email: 'existing@example.com' },
        ],
        roles: [
          { id: 1, code: 'C01', description: 'admin' },
          { id: 2, code: 'C02', description: 'user' },
        ],
      },
    },
    isFetching: false,
  }),
  // Cuenta de acceso (employee-user-linkage): el panel solo aparece en edición.
  useUnlinkEmployeeUserMutation: () => [vi.fn(), { isLoading: false }],
  useCreateEmployeeUserAccountMutation: () => [vi.fn(), { isLoading: false }],
  useLinkEmployeeUserMutation: () => [
    linkEmployeeUserMock,
    { isLoading: false },
  ],
}));

// El panel de cuenta consulta los roles de usuarios; sin Provider se mockea.
vi.mock('@/modules/users/api/usersApi', () => ({
  useGetAllUsersRolQuery: () => ({
    data: {
      data: [
        { id: 1, code: 'C01', description: 'admin' },
        { id: 2, code: 'C02', description: 'user' },
      ],
    },
  }),
  useLazyGetAllUsersQuery: () => [
    vi.fn(),
    {
      data: {
        data: {
          dataList: [
            { id: 9, name: 'Existing User', email: 'existing@example.com' },
          ],
        },
      },
      isFetching: false,
    },
  ],
}));

// Radix Select usa APIs de puntero y scroll que jsdom no implementa.
beforeAll(() => {
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.scrollIntoView = () => {};
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => {
  positionOptionsMock.mockReturnValue({
    data: {
      data: {
        dataList: [
          { id: 1, name: 'Analista' },
          { id: 2, name: 'Gerente' },
        ],
      },
    },
  });
  departmentOptionsMock.mockReturnValue({
    data: {
      data: {
        dataList: [
          { id: 1, name: 'Operaciones' },
          { id: 2, name: 'Ventas' },
        ],
      },
    },
  });
  linkEmployeeUserMock.mockClear();
});

const EMPLOYEE_ROW = {
  id: 7,
  name: 'Ana',
  lastName: 'Pérez',
  dni: '12345678',
  email: 'ana@example.com',
  phone: '',
  address: '',
  startDate: '2024-01-01T00:00:00.000Z',
  positionId: 1,
  position: 'Analista',
  departmentId: 1,
  department: 'Operaciones',
  salary: '2500.50',
  createdOn: '2024-01-02T00:00:00.000Z',
  updatedOn: null,
  userEmployeeCreatedName: 'Admin',
  userEmployeeUpdatedName: '',
  userId: 3,
  linkedUserName: 'Ana Pérez',
};

const renderDialog = (props = {}) => {
  const onSubmit = vi.fn();
  render(
    <EmployeesDialog
      openDialog
      onCloseDialog={() => {}}
      selectedRow={{}}
      onSubmit={onSubmit}
      onDeleteById={() => {}}
      actionDialog="Add employee"
      {...props}
    />
  );
  return { onSubmit };
};

/** Abre un select del diálogo y elige una opción por su texto. */
const selectOption = async (user, label, optionName) => {
  await user.click(screen.getByLabelText(label));
  await user.click(await screen.findByRole('option', { name: optionName }));
};

describe('EmployeesDialog - catalog selects', () => {
  it('lists the position and department catalog options', async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByLabelText(/position/i));
    expect(
      await screen.findByRole('option', { name: 'Analista' })
    ).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Gerente' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await user.click(screen.getByLabelText(/department/i));
    expect(
      await screen.findByRole('option', { name: 'Operaciones' })
    ).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Ventas' })).toBeInTheDocument();
  });

  it('submits the catalog ids as numbers on create', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderDialog();

    await user.type(screen.getByLabelText(/^name/i), 'Ana');
    await user.type(screen.getByLabelText(/last name/i), 'Pérez');
    await user.type(screen.getByLabelText(/dni/i), '12345678');
    await user.type(screen.getByLabelText(/email/i), 'ana@example.com');
    await user.type(screen.getByLabelText(/salary/i), '2500.5');

    await selectOption(user, /position/i, 'Gerente');
    await selectOption(user, /department/i, 'Ventas');

    await user.click(screen.getByRole('button', { name: /^save$/i }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          positionId: 2,
          departmentId: 2,
          name: 'Ana',
        })
      )
    );
    const payload = onSubmit.mock.calls[0][0];
    expect(typeof payload.positionId).toBe('number');
    expect(typeof payload.departmentId).toBe('number');
  });

  it('blocks submit and shows the translated errors when no catalog is selected', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderDialog();

    await user.type(screen.getByLabelText(/^name/i), 'Ana');
    await user.type(screen.getByLabelText(/last name/i), 'Pérez');
    await user.type(screen.getByLabelText(/dni/i), '12345678');
    await user.type(screen.getByLabelText(/email/i), 'ana@example.com');
    await user.type(screen.getByLabelText(/salary/i), '2500.5');
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    expect(
      await screen.findByText('Position is required.')
    ).toBeInTheDocument();
    expect(screen.getByText('Department is required.')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('links an existing user account from the dialog', async () => {
    const user = userEvent.setup();
    renderDialog({
      selectedRow: { ...EMPLOYEE_ROW, userId: null, linkedUserName: null },
    });

    await user.click(screen.getByRole('button', { name: /^link user$/i }));
    await user.click(screen.getByLabelText(/^link user$/i));
    await user.click(
      await screen.findByRole('option', { name: /existing user/i })
    );
    await user.click(
      screen.getAllByRole('button', { name: /^link user$/i })[1]
    );

    await waitFor(() =>
      expect(linkEmployeeUserMock).toHaveBeenCalledWith({ id: 7, userId: 9 })
    );
    expect(await screen.findByText('User account linked')).toBeInTheDocument();
  });

  it('keeps the current catalog labels visible when options fail to load', () => {
    positionOptionsMock.mockReturnValue({ error: { status: 500 } });
    departmentOptionsMock.mockReturnValue({ error: { status: 500 } });

    renderDialog({ selectedRow: EMPLOYEE_ROW });

    expect(screen.getByLabelText(/position/i)).toHaveTextContent('Analista');
    expect(screen.getByLabelText(/department/i)).toHaveTextContent(
      'Operaciones'
    );
  });

  it('prefills the selects on edit and PATCHes only the changed catalog', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderDialog({ selectedRow: EMPLOYEE_ROW });

    expect(screen.getByLabelText(/position/i)).toHaveTextContent('Analista');
    expect(screen.getByLabelText(/department/i)).toHaveTextContent(
      'Operaciones'
    );

    await selectOption(user, /position/i, 'Gerente');
    await user.click(screen.getByRole('button', { name: /^update$/i }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({ id: 7, body: { positionId: 2 } })
    );
  });
});
