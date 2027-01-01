import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

import { PayrollDatatable } from './PayrollDatatable';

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
    employeeName: 'Alice Anders',
    month: 'January',
    year: 2026,
    baseSalary: 4500000,
    extraHours: 8,
    deductions: 120000,
    totalPayment: 4780000,
    userPayrollCreatedName: 'Oliver Ops',
    createdOn: '2026-01-05T10:00:00',
    userPayrollUpdatedName: 'Oliver Ops',
    updatedOn: '2026-01-06T10:00:00',
    paymentStatus: 'DRAFT',
    paymentDate: '2026-01-06T10:00:00',
  },
  {
    id: 2,
    employeeName: 'Bob Bright',
    month: 'January',
    year: 2026,
    baseSalary: 3800000,
    extraHours: 0,
    deductions: 95000,
    totalPayment: 3705000,
    userPayrollCreatedName: 'Oliver Ops',
    createdOn: '2026-01-06T10:00:00',
    userPayrollUpdatedName: null,
    updatedOn: null,
    paymentStatus: 'PAID',
    paymentDate: '2026-01-06T09:15:00',
  },
  {
    id: 3,
    employeeName: 'Cara Chen',
    month: 'January',
    year: 2026,
    baseSalary: 5200000,
    extraHours: 4,
    deductions: 140000,
    totalPayment: 5320000,
    userPayrollCreatedName: 'Ivy Inspector',
    createdOn: '2026-01-07T10:00:00',
    userPayrollUpdatedName: 'Ivy Inspector',
    updatedOn: '2026-01-08T10:00:00',
    paymentStatus: 'CANCELLED',
    paymentDate: null,
  },
];

const renderDatatable = () =>
  render(
    <PayrollDatatable
      dataPayroll={{
        data: { dataList: FIXTURE_ROWS, total: FIXTURE_ROWS.length },
      }}
      onEditDialog={() => {}}
      pagination={{ pageIndex: 0, pageSize: 10 }}
      onPaginationChange={() => {}}
    />
  );

describe('PayrollDatatable - UI snapshot', () => {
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
