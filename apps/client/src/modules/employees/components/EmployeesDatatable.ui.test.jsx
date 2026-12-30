import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

import { EmployeesDatatable } from './EmployeesDatatable';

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

// Fechas sin Z = hora local (PPP idéntico en local y CI). El salario se
// formatea con Intl es-CO/COP, determinista para un mismo build de Node.
const FIXTURE_ROWS = [
  {
    id: 1,
    name: 'Alice',
    lastName: 'Anders',
    dni: '100111222',
    email: 'alice@example.com',
    position: 'Engineer',
    department: 'R&D',
    salary: 4500000,
    userEmployeeCreatedName: 'Oliver Ops',
    createdOn: '2026-01-05T10:00:00',
    userEmployeeUpdatedName: 'Oliver Ops',
    updatedOn: '2026-01-06T10:00:00',
    userId: 3,
    linkedUserName: 'Alice Anders',
  },
  {
    id: 2,
    name: 'Bob',
    lastName: 'Bright',
    dni: '100333444',
    email: 'bob@example.com',
    position: 'Designer',
    department: 'Product',
    salary: 3800000,
    userEmployeeCreatedName: 'Oliver Ops',
    createdOn: '2026-01-06T10:00:00',
    userEmployeeUpdatedName: null,
    updatedOn: null,
    userId: null,
    linkedUserName: null,
  },
  {
    id: 3,
    name: 'Cara',
    lastName: 'Chen',
    dni: '100555666',
    email: 'cara@example.com',
    position: 'Analyst',
    department: 'Finance',
    salary: 5200000,
    userEmployeeCreatedName: 'Ivy Inspector',
    createdOn: '2026-01-07T10:00:00',
    userEmployeeUpdatedName: 'Ivy Inspector',
    updatedOn: '2026-01-08T10:00:00',
    userId: 5,
    linkedUserName: null,
  },
];

const renderDatatable = () =>
  render(
    <EmployeesDatatable
      dataEmployees={{ dataList: FIXTURE_ROWS, total: FIXTURE_ROWS.length }}
      onEditDialog={() => {}}
      pagination={{ pageIndex: 0, pageSize: 10 }}
      onPaginationChange={() => {}}
    />
  );

describe('EmployeesDatatable - UI snapshot', () => {
  // Segmentación (D7 + tasks 3.3): una entrada por cabecera, por celda de fila y por control de paginación,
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
