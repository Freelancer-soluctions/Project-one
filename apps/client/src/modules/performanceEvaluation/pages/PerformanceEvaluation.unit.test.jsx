import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the
// PerformanceEvaluation page before refactoring it (task 17).

const mocks = vi.hoisted(() => ({
  triggerEvaluations: vi.fn(),
  updateEvaluationById: vi.fn(),
  createEvaluation: vi.fn(),
  deleteEvaluationById: vi.fn(),
}));

vi.mock('../api/performanceEvaluationApi', () => ({
  useLazyGetAllPerformanceEvaluationsQuery: () => [
    mocks.triggerEvaluations,
    { data: { data: [] }, isLoading: false, isFetching: false },
  ],
  useUpdatePerformanceEvaluationByIdMutation: () => [
    mocks.updateEvaluationById,
    { isLoading: false },
  ],
  useCreatePerformanceEvaluationMutation: () => [
    mocks.createEvaluation,
    { isLoading: false },
  ],
  useDeletePerformanceEvaluationByIdMutation: () => [
    mocks.deleteEvaluationById,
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

vi.mock('../components/PerformanceEvaluationDialog', () => ({
  PerformanceEvaluationDialog: (props) =>
    // eslint-disable-next-line react/prop-types
    props.openDialog ? <div role="dialog" /> : null,
}));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

import i18n from '@/config/i18n';

import PerformanceEvaluation from './PerformanceEvaluation';

const renderPage = () =>
  render(
    <MemoryRouter>
      <PerformanceEvaluation />
    </MemoryRouter>
  );

describe('PerformanceEvaluation page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta al montar con página 1 y limit 20', async () => {
    renderPage();

    await waitFor(() => {
      expect(mocks.triggerEvaluations).toHaveBeenCalledWith({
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
