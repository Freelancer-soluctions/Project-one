import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

import { VacationDatatable } from './VacationDatatable';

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

// startDate/endDate llaman format() directamente → no nulos. Fechas sin Z
// = hora local, PPP idéntico en local y CI (UTC). El status renderiza un
// Badge con la traducción `status.<valor>` (i18n fijo a en por setup).
const FIXTURE_ROWS = [
  {
    id: 1,
    reason: 'Family trip',
    comments: 'Approved without notes',
    paid: true,
    userVacationApprovedName: 'Oliver Ops',
    approvedAt: '2026-01-05T12:00:00',
    userVacationRejectedName: null,
    rejectedAt: null,
    employee: { name: 'Alice', lastName: 'Anders' },
    startDate: '2026-02-02T10:00:00',
    endDate: '2026-02-06T10:00:00',
    status: 'APPROVED',
    userVacationCreatedName: 'Oliver Ops',
    createdOn: '2026-01-05T10:00:00',
    userVacationUpdatedName: 'Oliver Ops',
    updatedOn: '2026-01-06T10:00:00',
  },
  {
    id: 2,
    reason: 'Medical appointment',
    comments: null,
    paid: false,
    userVacationApprovedName: null,
    approvedAt: null,
    userVacationRejectedName: null,
    rejectedAt: null,
    employee: { name: 'Bob', lastName: 'Bright' },
    startDate: '2026-03-09T10:00:00',
    endDate: '2026-03-13T10:00:00',
    status: 'PENDING',
    userVacationCreatedName: 'Ivy Inspector',
    createdOn: '2026-01-06T10:00:00',
    userVacationUpdatedName: null,
    updatedOn: null,
  },
  {
    id: 3,
    reason: 'Personal matters',
    comments: 'Overlaps another request',
    paid: true,
    userVacationApprovedName: null,
    approvedAt: null,
    userVacationRejectedName: 'Ivy Inspector',
    rejectedAt: '2026-01-08T10:00:00',
    employee: { name: 'Cara', lastName: 'Chen' },
    startDate: '2026-04-01T10:00:00',
    endDate: '2026-04-02T10:00:00',
    status: 'REJECTED',
    userVacationCreatedName: 'Oliver Ops',
    createdOn: '2026-01-07T10:00:00',
    userVacationUpdatedName: 'Ivy Inspector',
    updatedOn: '2026-01-08T10:00:00',
  },
];

const renderDatatable = () =>
  render(
    <VacationDatatable
      dataVacations={{
        data: { dataList: FIXTURE_ROWS, total: FIXTURE_ROWS.length },
      }}
      onEditDialog={() => {}}
      pagination={{ pageIndex: 0, pageSize: 10 }}
      onPaginationChange={() => {}}
    />
  );

describe('VacationDatatable - UI snapshot', () => {
  // Segmentación (D7 + tasks 3.5): una entrada por cabecera, por celda de fila y por control de paginación.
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
