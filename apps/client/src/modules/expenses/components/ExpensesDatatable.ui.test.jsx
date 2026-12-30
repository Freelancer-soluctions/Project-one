import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

import { ExpensesDatatable } from './ExpensesDatatable';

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

// Fechas SIN sufijo Z (hora local): date-fns `PPP` imprime el mismo día en
// cualquier zona horaria (local y CI = UTC).
const FIXTURE_ROWS = [
  {
    id: 1,
    description: 'Office supplies',
    total: 150.5,
    category: 'operations',
    userExpenseCreatedName: 'Oliver Ops',
    createdOn: '2026-01-05T10:00:00',
    userExpenseUpdatedName: 'Oliver Ops',
    updatedOn: '2026-01-06T10:00:00',
    paymentMethod: 'CARD',
    providerName: 'Acme',
    receiptUrl: 'https://example.com/r.pdf',
  },
  {
    id: 2,
    description: 'Team lunch',
    total: 80,
    category: 'meals',
    userExpenseCreatedName: 'Ivy Inspector',
    createdOn: '2026-01-06T10:00:00',
    userExpenseUpdatedName: null,
    updatedOn: null,
    paymentMethod: null,
    providerName: null,
    receiptUrl: null,
  },
  {
    id: 3,
    description: 'Cloud hosting',
    total: 320.75,
    category: 'infrastructure',
    userExpenseCreatedName: 'Oliver Ops',
    createdOn: '2026-01-07T10:00:00',
    userExpenseUpdatedName: 'Ivy Inspector',
    updatedOn: '2026-01-08T10:00:00',
    paymentMethod: 'TRANSFER',
    providerName: 'Globex',
    receiptUrl: null,
  },
];

const renderDatatable = () =>
  render(
    <ExpensesDatatable
      dataExpenses={{ dataList: FIXTURE_ROWS, total: FIXTURE_ROWS.length }}
      onEditDialog={() => {}}
      pagination={{ pageIndex: 0, pageSize: 10 }}
      onPaginationChange={() => {}}
    />
  );

describe('ExpensesDatatable - UI snapshot', () => {
  // Segmentación (D7 + tasks 3.2): una entrada por cabecera, por celda de fila y por control de paginación,
  // cada una muy por debajo de 50 líneas.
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
