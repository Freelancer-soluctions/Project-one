import fc from 'fast-check';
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
].flatMap((m) =>
  Object.values(m).filter(
    (v) => v && typeof v === 'object' && typeof v.safeParse === 'function'
  )
);

describe('Zod schemas never-throw properties', () => {
  it('every Zod schema safeParses arbitrary input without throwing', () => {
    fc.assert(
      fc.property(fc.anything(), (input) => {
        for (const s of schemas) {
          expect(() => s.safeParse(input)).not.toThrow();
        }
        return true;
      })
    );
  });

  it('discovers at least one schema', () => {
    expect(schemas.length).toBeGreaterThan(0);
  });
});
