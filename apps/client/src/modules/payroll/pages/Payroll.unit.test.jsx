import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the Payroll page
// before refactoring it (refactor-react-modules, task 16).

const mocks = vi.hoisted(() => ({
  triggerPayroll: vi.fn(),
  updatePayrollById: vi.fn(),
  createPayroll: vi.fn(),
  deletePayrollById: vi.fn(),
}));

vi.mock('../api/payrollApi', () => ({
  useLazyGetAllPayrollQuery: () => [
    mocks.triggerPayroll,
    { data: { data: [] }, isLoading: false, isFetching: false },
  ],
  useUpdatePayrollByIdMutation: () => [
    mocks.updatePayrollById,
    { isLoading: false },
  ],
  useCreatePayrollMutation: () => [mocks.createPayroll, { isLoading: false }],
  useDeletePayrollByIdMutation: () => [
    mocks.deletePayrollById,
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

vi.mock('../components/PayrollDialog', () => ({
  PayrollDialog: (props) =>
    // eslint-disable-next-line react/prop-types
    props.openDialog ? <div role="dialog" /> : null,
}));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

import i18n from '@/config/i18n';

import Payroll from './Payroll';

const renderPage = () =>
  render(
    <MemoryRouter>
      <Payroll />
    </MemoryRouter>
  );

describe('Payroll page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta de nóminas al montar con página 1 y limit 20', async () => {
    renderPage();

    await waitFor(() => {
      expect(mocks.triggerPayroll).toHaveBeenCalledWith({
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
