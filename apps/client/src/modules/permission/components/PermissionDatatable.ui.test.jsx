import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

import { PermissionDatatable } from './PermissionDatatable';

// El setup global mockea @tanstack/react-table; este snapshot necesita la
// librería REAL para renderizar cabeceras, filtros y las 3 filas fixture.
vi.mock('@tanstack/react-table', async (importOriginal) => {
  const actual = await importOriginal();
  return actual;
});

beforeAll(() => {
  vi.setSystemTime(new Date(2026, 0, 15));
});

afterAll(() => {
  vi.useRealTimers();
});

// Fechas sin Z = hora local (PPP idéntico en local y CI = UTC).
const FIXTURE_ROWS = [
  {
    id: 1,
    comments: 'Approved without notes',
    paid: true,
    userPermissionApprovedName: 'Oliver Ops',
    approvedAt: '2026-01-05T12:00:00',
    userPermissionRejectedName: null,
    rejectedAt: null,
    employeeName: 'Alice Anders',
    type: 'Vacation',
    startDate: '2026-02-02T10:00:00',
    endDate: '2026-02-06T10:00:00',
    reason: 'Family trip',
    status: 'APPROVED',
    userPermissionCreatedName: 'Oliver Ops',
    createdOn: '2026-01-05T10:00:00',
    userPermissionUpdatedName: 'Oliver Ops',
    updatedOn: '2026-01-06T10:00:00',
  },
  {
    id: 2,
    comments: null,
    paid: false,
    userPermissionApprovedName: null,
    approvedAt: null,
    userPermissionRejectedName: null,
    rejectedAt: null,
    employeeName: 'Bob Bright',
    type: 'Medical',
    startDate: '2026-02-10T10:00:00',
    endDate: '2026-02-11T10:00:00',
    reason: 'Doctor appointment',
    status: 'PENDING',
    userPermissionCreatedName: 'Oliver Ops',
    createdOn: '2026-01-06T10:00:00',
    userPermissionUpdatedName: null,
    updatedOn: null,
  },
  {
    id: 3,
    comments: 'Overlaps another request',
    paid: true,
    userPermissionApprovedName: null,
    approvedAt: null,
    userPermissionRejectedName: 'Ivy Inspector',
    rejectedAt: '2026-01-08T10:00:00',
    employeeName: 'Cara Chen',
    type: 'Personal',
    startDate: '2026-03-01T10:00:00',
    endDate: '2026-03-02T10:00:00',
    reason: 'Personal errand',
    status: 'REJECTED',
    userPermissionCreatedName: 'Ivy Inspector',
    createdOn: '2026-01-07T10:00:00',
    userPermissionUpdatedName: 'Ivy Inspector',
    updatedOn: '2026-01-08T10:00:00',
  },
];

const renderDatatable = () =>
  render(
    <PermissionDatatable
      dataPermissions={{
        data: { dataList: FIXTURE_ROWS, total: FIXTURE_ROWS.length },
      }}
      onEditDialog={() => {}}
      pagination={{ pageIndex: 0, pageSize: 10 }}
      onPaginationChange={() => {}}
    />
  );

describe('PermissionDatatable - UI snapshot', () => {
  // Segmentación (D7 + tasks 3.3): una entrada por cabecera, por celda de fila y por control de paginación.
  it('renders each column header with its filter', () => {
    const { container } = renderDatatable();
    container.querySelectorAll('thead th').forEach((_, index) => {
      expect(container).toMatchTableSnapshot(
        `thead th:nth-child(${index + 1})`,
        `column header ${index + 1} with sort and filter`
      );
    });
  });

  it('renders each frozen fixture row', () => {
    const { container } = renderDatatable();
    container.querySelectorAll('tbody tr').forEach((row, rowIndex) => {
      Array.from(row.children).forEach((_, cellIndex) => {
        expect(container).toMatchTableSnapshot(
          `tbody tr:nth-child(${rowIndex + 1}) td:nth-child(${cellIndex + 1})`,
          `fixture row ${rowIndex + 1} cell ${cellIndex + 1}`
        );
      });
    });
  });

  it('renders the pagination controls', () => {
    const { container } = renderDatatable();
    const pager = container.querySelector('.flex.flex-wrap.items-center.gap-2');
    Array.from(pager.children).forEach((control, index) => {
      expect(control).toMatchSnapshot(`pagination control ${index + 1}`);
    });

    expect(container.firstChild.lastElementChild).toMatchSnapshot(
      'pagination showing row count'
    );
  });
});
