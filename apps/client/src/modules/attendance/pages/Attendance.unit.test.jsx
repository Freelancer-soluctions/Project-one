import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the Attendance page
// before refactoring it (refactor-react-modules, task 4).

const mocks = vi.hoisted(() => ({
  triggerAttendance: vi.fn(),
  updateAttendanceById: vi.fn(),
  createAttendance: vi.fn(),
  deleteAttendanceById: vi.fn(),
}));

vi.mock('../api/attendanceApi', () => ({
  useLazyGetAllAttendanceQuery: () => [
    mocks.triggerAttendance,
    { data: { data: [] }, isLoading: false, isFetching: false },
  ],
  useUpdateAttendanceByIdMutation: () => [
    mocks.updateAttendanceById,
    { isLoading: false },
  ],
  useCreateAttendanceMutation: () => [
    mocks.createAttendance,
    { isLoading: false },
  ],
  useDeleteAttendanceByIdMutation: () => [
    mocks.deleteAttendanceById,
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

// Radix needs ResizeObserver in jsdom.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

import i18n from '@/config/i18n';

import Attendance from './Attendance';

const renderPage = () =>
  render(
    <MemoryRouter>
      <Attendance />
    </MemoryRouter>
  );

describe('Attendance page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta de asistencias al montar con página 1 y limit 20', async () => {
    renderPage();

    await waitFor(() => {
      expect(mocks.triggerAttendance).toHaveBeenCalledWith({
        page: 1,
        limit: 20,
      });
    });
  });

  it('abre el diálogo de alta con el título "Add attendance" al pulsar "Add"', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: /^add/i }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Add attendance')).toBeInTheDocument();
  });
});
