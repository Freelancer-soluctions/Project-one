import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import * as M0 from '@/modules/attendance/utils/schema';
import * as M1 from '@/modules/auth/utils/schema';
import * as M2 from '@/modules/clientOrder/utils/schema';
import * as M3 from '@/modules/clients/utils/schema';
import * as M4 from '@/modules/employeeCatalogs/utils/schema';
import * as M5 from '@/modules/employees/utils/schema';
import * as M6 from '@/modules/events/utils/schema';
import * as M7 from '@/modules/expenses/utils/schema';
import * as M8 from '@/modules/inventoryMovement/utils/schema';
import * as M9 from '@/modules/news/utils/schema';
import * as M10 from '@/modules/notes/utils/schema';
import * as M11 from '@/modules/payroll/utils/schema';
import * as M12 from '@/modules/performanceEvaluation/utils/schema';
import * as M13 from '@/modules/permission/utils/schema';
import * as M14 from '@/modules/products/utils/schema';
import * as M15 from '@/modules/providerOrder/utils/schema';
import * as M16 from '@/modules/providers/utils/schema';
import * as M17 from '@/modules/purchase/utils/schema';
import * as M18 from '@/modules/sales/utils/schema';
import * as M19 from '@/modules/settingsProductCategories/utils/schema';
import * as M20 from '@/modules/stock/utils/schema';
import * as M21 from '@/modules/users/utils/schema';
import * as M22 from '@/modules/vacation/utils/schema';
import * as M23 from '@/modules/warehouse/utils/schema';

const namespaces = [
  ['attendance', M0],
  ['auth', M1],
  ['clientOrder', M2],
  ['clients', M3],
  ['employeeCatalogs', M4],
  ['employees', M5],
  ['events', M6],
  ['expenses', M7],
  ['inventoryMovement', M8],
  ['news', M9],
  ['notes', M10],
  ['payroll', M11],
  ['performanceEvaluation', M12],
  ['permission', M13],
  ['products', M14],
  ['providerOrder', M15],
  ['providers', M16],
  ['purchase', M17],
  ['sales', M18],
  ['settingsProductCategories', M19],
  ['stock', M20],
  ['users', M21],
  ['vacation', M22],
  ['warehouse', M23],
];

const isSchema = (value) =>
  value && typeof value === 'object' && typeof value.safeParse === 'function';

const validFixtures = {
  'attendance.AttendanceSchema': {
    employeeId: 1,
    date: new Date('2026-01-01T00:00:00.000Z'),
    entryTime: '09:00',
    exitTime: '17:00',
    workedHours: 8,
  },
  'auth.signInSchema': {
    email: 'user@example.com',
    password: 'secret1',
  },
  'auth.signUpSchema': {
    email: 'user@example.com',
    password: 'secret1',
  },
  'clientOrder.ClientOrderDetailSchema': {
    productId: 1,
    quantity: 1,
    unitPrice: 10,
  },
  'clientOrder.ClientOrderSchema': {
    clientId: 1,
    details: [{ productId: 1, quantity: 1, unitPrice: 10 }],
  },
  'clientOrder.ClientOrderFiltersSchema': {},
  'clients.ClientSchema': {
    name: 'Ana',
    email: 'ana@example.com',
    phone: '5551234567',
    address: 'Street 1',
  },
  'clients.ClientsFiltersSchema': {},
  'employeeCatalogs.EmployeeCatalogSchema': {
    code: 'DEV',
    name: 'Developer',
    active: true,
  },
  'employeeCatalogs.EmployeeCatalogFiltersSchema': {},
  'employees.EmployeeSchema': {
    name: 'Ana',
    lastName: 'Perez',
    dni: '12345678',
    email: 'ana@example.com',
    startDate: new Date('2026-01-01T00:00:00.000Z'),
    positionId: 1,
    departmentId: 1,
    salary: '1000',
  },
  'employees.EmployeeAccountSchema': {
    password: '12345678',
    roleId: 1,
  },
  'employees.EmployeeFiltersSchema': {},
  'events.EventsDialogSchema': {
    title: 'Meeting',
    description: 'Planning',
    startTime: '09:00',
    endTime: '10:00',
    eventDate: new Date('2026-01-01T00:00:00.000Z'),
    type: '1',
    modality: 'ONLINE',
    meetingUrl: 'https://example.com/meeting',
  },
  'expenses.ExpenseSchema': {
    description: 'Rent',
    total: 100.5,
    category: 'RENTAL',
  },
  'expenses.ExpensesFiltersSchema': {},
  'inventoryMovement.InventoryMovementSchema': {
    productId: '1',
    warehouseId: '1',
    quantity: '2',
    type: 'ENTRY',
  },
  'news.NewsDialogSchema': {
    description: 'News',
    status: { id: 1, code: 'A', description: 'Desc' },
  },
  'news.NewsFiltersSchema': {},
  'notes.NotesCreateDialogSchema': {
    title: 'Note',
    content: 'Body',
    status: { id: 1, code: 'TODO', title: 'To do' },
  },
  'notes.notesEditDialogSchema': {
    title: 'Note',
    content: 'Body',
  },
  'payroll.PayrollSchema': {
    employeeId: 1,
    month: 1,
    year: 2025,
    baseSalary: 1000,
    deductions: 0,
  },
  'performanceEvaluation.PerformanceEvaluationSchema': {
    employeeId: 1,
    date: new Date('2026-01-01T00:00:00.000Z'),
    calification: 8,
  },
  'permission.PermissionSchema': {
    employeeId: 1,
    type: 'SICK',
    startDate: new Date('2026-01-01T00:00:00.000Z'),
    endDate: new Date('2026-01-02T00:00:00.000Z'),
    reason: 'Ill',
  },
  'products.ProductsSchema': {
    sku: 'SKU1',
    name: 'Product',
    category: { id: 1 },
    status: { id: 1 },
    provider: { id: 1 },
    price: '10.50',
    cost: '5.25',
  },
  'products.attributesSchema': {
    attributes: [
      {
        createdOn: new Date('2026-01-01T00:00:00.000Z'),
        name: 'Color',
        description: 'Red',
      },
    ],
  },
  'providerOrder.ProviderOrderDetailSchema': {
    productId: 1,
    quantity: 1,
    estimatedPrice: 10,
  },
  'providerOrder.ProviderOrderSchema': {
    supplierId: 1,
    details: [{ productId: 1, quantity: 1, estimatedPrice: 10 }],
  },
  'providerOrder.ProviderOrdersFiltersSchema': {},
  'providers.ProvidersDialogSchema': {
    name: 'Proveedor',
    status: true,
  },
  'purchase.PurchaseSchema': {
    providerId: '1',
    total: '10',
    details: [{ productId: '1', quantity: '1', price: '5' }],
  },
  'purchase.PurchaseFiltersSchema': {},
  'sales.SaleSchema': {
    clientId: '1',
    total: '10',
    details: [{ productId: '1', quantity: '1', price: '5' }],
  },
  'sales.SalesFiltersSchema': {},
  'settingsProductCategories.SettingsProductCategoriesSchema': {
    description: 'Category',
    code: 'ABC',
  },
  'stock.StockSchema': {
    quantity: '1',
    minimum: '1',
    maximum: '2',
    unitMeasure: 'PIECES',
    productId: '1',
    warehouseId: '1',
  },
  'users.UserSchema': {
    user: {
      name: 'Ana',
      email: 'ana@example.com',
      telephone: '5551234567',
      birthday: new Date('1990-01-01T00:00:00.000Z'),
      startDate: new Date('2026-01-01T00:00:00.000Z'),
      socialSecurity: '123456789',
      zipcode: '12345',
      state: 'State',
      city: 'City',
      isAdmin: false,
      status: { id: 1 },
      roles: { id: 1 },
    },
    permissions: [],
  },
  'users.UsersFiltersSchema': {},
  'vacation.VacationSchema': {
    employeeId: 1,
    startDate: new Date('2026-01-01T00:00:00.000Z'),
    endDate: new Date('2026-01-02T00:00:00.000Z'),
  },
  'warehouse.WarehouseSchema': {
    name: 'Warehouse',
    status: 'ACTIVE',
  },
};

const explicitInvalid = {
  'clientOrder.ClientOrderFiltersSchema': [{ clientId: 123 }],
  'clients.ClientsFiltersSchema': [{ email: 'not-an-email' }],
  'employeeCatalogs.EmployeeCatalogFiltersSchema': [{ active: 'maybe' }],
  'employees.EmployeeFiltersSchema': [{ positionId: 'abc' }],
  'expenses.ExpensesFiltersSchema': [{ description: 123 }],
  'news.NewsFiltersSchema': [
    {
      fdate: new Date('2026-01-02T00:00:00.000Z'),
      tdate: new Date('2026-01-01T00:00:00.000Z'),
    },
  ],
  'providerOrder.ProviderOrdersFiltersSchema': [{ supplierId: 123 }],
  'purchase.PurchaseFiltersSchema': [{ minTotal: '10', maxTotal: '5' }],
  'sales.SalesFiltersSchema': [{ minTotal: '10', maxTotal: '5' }],
  'users.UsersFiltersSchema': [{ email: 'not-an-email' }],
};

const cases = namespaces.flatMap(([moduleName, namespace]) =>
  Object.entries(namespace)
    .filter(([, value]) => isSchema(value))
    .map(([exportName, schema]) => {
      const key = `${moduleName}.${exportName}`;
      return {
        key,
        schema,
        valid: validFixtures[key],
        invalid: explicitInvalid[key] ?? [],
      };
    })
);

const invalidCandidatesFor = (testCase) => {
  const invalid = [...(testCase.invalid ?? []), '__invalid__', null, 0, []];
  if (testCase.valid && typeof testCase.valid === 'object') {
    for (const key of Object.keys(testCase.valid)) {
      const missing = { ...testCase.valid };
      delete missing[key];
      invalid.push(missing);
      invalid.push({ ...testCase.valid, [key]: { __wrong_type__: true } });
    }
  }
  return invalid;
};

describe('Zod schemas (remaining candidates)', () => {
  it('discovers every remaining Zod schema and has a valid fixture', () => {
    expect(cases.length).toBeGreaterThan(0);
    expect(cases.map((testCase) => testCase.key).sort()).toEqual(
      Object.keys(validFixtures).sort()
    );
    for (const testCase of cases) {
      expect(testCase.valid).toBeDefined();
    }
  });

  it('every Zod schema safeParses arbitrary input without throwing', async () => {
    await fc.assert(
      fc.asyncProperty(fc.anything(), (input) => {
        for (const { schema } of cases) {
          expect(() => schema.safeParse(input)).not.toThrow();
        }
        return true;
      })
    );
  });

  it('accepts a valid fixture for every Zod schema', () => {
    for (const { schema, valid } of cases) {
      expect(() => schema.safeParse(valid)).not.toThrow();
      expect(schema.safeParse(valid).success).toBe(true);
    }
  });

  it('rejects invalid payloads for every Zod schema', () => {
    for (const testCase of cases) {
      for (const invalid of invalidCandidatesFor(testCase)) {
        expect(() => testCase.schema.safeParse(invalid)).not.toThrow();
        expect(testCase.schema.safeParse(invalid).success).toBe(false);
      }
    }
  });
});
