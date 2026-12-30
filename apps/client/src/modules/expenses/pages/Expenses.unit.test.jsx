import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the Expenses page
// before refactoring it (refactor-react-modules, task 11).

const mocks = vi.hoisted(() => ({
  triggerExpenses: vi.fn(),
  updateExpenseById: vi.fn(),
  createExpense: vi.fn(),
  deleteExpenseById: vi.fn(),
}));

vi.mock('../api/expensesApi', () => ({
  useLazyGetAllExpensesQuery: () => [
    mocks.triggerExpenses,
    { data: { data: [] }, isLoading: false, isFetching: false },
  ],
  useUpdateExpenseByIdMutation: () => [
    mocks.updateExpenseById,
    { isLoading: false },
  ],
  useCreateExpenseMutation: () => [mocks.createExpense, { isLoading: false }],
  useDeleteExpenseByIdMutation: () => [
    mocks.deleteExpenseById,
    { isLoading: false },
  ],
}));

// Cross-feature read (providers catalog) used by the page.
vi.mock('@/api/providersAPI', () => ({
  useGetAllProvidersFiltersQuery: () => ({ data: { data: [] } }),
}));

// Radix needs ResizeObserver in jsdom.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

import i18n from '@/config/i18n';

import Expenses from './Expenses';

const renderPage = () =>
  render(
    <MemoryRouter>
      <Expenses />
    </MemoryRouter>
  );

describe('Expenses page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta de gastos al montar con página 1 y limit 20', async () => {
    renderPage();

    await waitFor(() => {
      expect(mocks.triggerExpenses).toHaveBeenCalledWith({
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
