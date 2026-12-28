import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
vi.mock('../../../src/config/db.js', () => ({ default: {} }));
import * as M0 from '../../../src/modules/attendance/schemas/attendance.joi';
import * as M1 from '../../../src/modules/auth/schemas/auth.joi';
import * as M2 from '../../../src/modules/clientOrder/schemas/clientOrder.joi';
import * as M3 from '../../../src/modules/clients/schemas/clients.joi';
import * as M4 from '../../../src/modules/departments/schemas/departments.joi';
import * as M5 from '../../../src/modules/employees/schemas/employees.joi';
import * as M6 from '../../../src/modules/events/schemas/events.joi';
import * as M7 from '../../../src/modules/expenses/schemas/expenses.joi';
import * as M8 from '../../../src/modules/inventoryMovement/schemas/inventoryMovement.joi';
import * as M9 from '../../../src/modules/news/schemas/news.joi';
import * as M10 from '../../../src/modules/notes/schemas/notes.joi';
import * as M11 from '../../../src/modules/payroll/schemas/payroll.joi';
import * as M12 from '../../../src/modules/performanceEvaluation/schemas/performanceEvaluation.joi';
import * as M13 from '../../../src/modules/permission/schemas/permission.joi';
import * as M14 from '../../../src/modules/positions/schemas/positions.joi';
import * as M15 from '../../../src/modules/products/schemas/products.joi';
import * as M16 from '../../../src/modules/providerOrder/schemas/providerOrder.joi';
import * as M17 from '../../../src/modules/providers/schemas/providers.joi';
import * as M18 from '../../../src/modules/purchase/schemas/purchase.joi';
import * as M19 from '../../../src/modules/sales/schemas/sales.joi';
import * as M20 from '../../../src/modules/settings/schemas/settings.joi';
import * as M21 from '../../../src/modules/stock/schemas/stock.joi';
import * as M22 from '../../../src/modules/users/schemas/users.joi';
import * as M23 from '../../../src/modules/vacation/schemas/vacation.joi';
import * as M24 from '../../../src/modules/warehouse/schemas/warehouse.joi';
import * as M25 from '../../../src/modules/orders/money.joi';

const schemas = [
  M0,
  M1,
  M2,
  M3,
  M4,
  M5,
  M6,
  M7,
  M8,
  M9,
  M10,
  M11,
  M12,
  M13,
  M14,
  M15,
  M16,
  M17,
  M18,
  M19,
  M20,
  M21,
  M22,
  M23,
  M24,
  M25,
].flatMap((m) =>
  Object.values(m).filter(
    (v) => v && typeof v === 'object' && typeof v.validate === 'function'
  )
);

describe('Joi schemas never-throw properties', () => {
  it('every Joi schema validates arbitrary input without throwing', () => {
    fc.assert(
      fc.property(fc.anything(), (input) => {
        for (const s of schemas) {
          expect(() =>
            s.validate(input, { convert: true, stripUnknown: true })
          ).not.toThrow();
        }
        return true;
      })
    );
  });

  it('discovers at least one schema', () => {
    expect(schemas.length).toBeGreaterThan(0);
  });
});
