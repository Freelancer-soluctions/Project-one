import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../src/config/db.js', () => ({ default: {} }));

import * as M0 from '../../../src/modules/auth/schemas/auth.joi';
import * as M1 from '../../../src/modules/clientOrder/schemas/clientOrder.joi';
import * as M2 from '../../../src/modules/clients/schemas/clients.joi';
import * as M3 from '../../../src/modules/departments/schemas/departments.joi';
import * as M4 from '../../../src/modules/employees/schemas/employees.joi';
import * as M5 from '../../../src/modules/events/schemas/events.joi';
import * as M6 from '../../../src/modules/expenses/schemas/expenses.joi';
import * as M7 from '../../../src/modules/inventoryMovement/schemas/inventoryMovement.joi';
import * as M8 from '../../../src/modules/news/schemas/news.joi';
import * as M9 from '../../../src/modules/notes/schemas/notes.joi';
import * as M10 from '../../../src/modules/payroll/schemas/payroll.joi';
import * as M11 from '../../../src/modules/performanceEvaluation/schemas/performanceEvaluation.joi';
import * as M12 from '../../../src/modules/permission/schemas/permission.joi';
import * as M13 from '../../../src/modules/positions/schemas/positions.joi';
import * as M14 from '../../../src/modules/products/schemas/products.joi';
import * as M15 from '../../../src/modules/providerOrder/schemas/providerOrder.joi';
import * as M16 from '../../../src/modules/providers/schemas/providers.joi';
import * as M17 from '../../../src/modules/purchase/schemas/purchase.joi';
import * as M18 from '../../../src/modules/sales/schemas/sales.joi';
import * as M19 from '../../../src/modules/settings/schemas/settings.joi';
import * as M20 from '../../../src/modules/users/schemas/users.joi';
import * as M21 from '../../../src/modules/vacation/schemas/vacation.joi';
import * as M22 from '../../../src/modules/warehouse/schemas/warehouse.joi';
import * as M23 from '../../../src/modules/orders/money.joi';
import * as Legacy from '../../../src/utils/joiSchemas/joi';

type JoiRule = { name: string; args?: Record<string, unknown> };
type JoiDescription = {
  type: string;
  flags?: Record<string, unknown>;
  rules?: JoiRule[];
  allow?: unknown[];
  keys?: Record<string, JoiDescription>;
  items?: JoiDescription[];
  whens?: unknown[];
};
type Validatable = {
  validate(
    value: unknown,
    options?: Record<string, unknown>
  ): { error?: unknown; value?: unknown };
  describe(): unknown;
};

const validateOptions = { convert: true, stripUnknown: true };
const invalidValidateOptions = { convert: true };

const isJoiSchema = (value: unknown): value is Validatable => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<Validatable>;
  return (
    typeof candidate.validate === 'function' &&
    typeof candidate.describe === 'function'
  );
};

const namespaces = [
  ['auth', M0],
  ['clientOrder', M1],
  ['clients', M2],
  ['departments', M3],
  ['employees', M4],
  ['events', M5],
  ['expenses', M6],
  ['inventoryMovement', M7],
  ['news', M8],
  ['notes', M9],
  ['payroll', M10],
  ['performanceEvaluation', M11],
  ['permission', M12],
  ['positions', M13],
  ['products', M14],
  ['providerOrder', M15],
  ['providers', M16],
  ['purchase', M17],
  ['sales', M18],
  ['settings', M19],
  ['users', M20],
  ['vacation', M21],
  ['warehouse', M22],
  ['orders', M23],
  ['utils/joiSchemas', Legacy],
] as const;

const schemas = namespaces.flatMap(([moduleName, namespace]) =>
  Object.entries(namespace)
    .filter(([, value]) => isJoiSchema(value))
    .map(([exportName, schema]) => ({
      name: `${moduleName}.${exportName}`,
      schema,
    }))
);

const descriptionOf = (schema: Validatable): JoiDescription =>
  schema.describe() as JoiDescription;

const findRule = (desc: JoiDescription, name: string): JoiRule | undefined =>
  desc.rules?.find((rule) => rule.name === name);

const ruleNumber = (desc: JoiDescription, name: string): number | undefined => {
  const limit = findRule(desc, name)?.args?.limit;
  return typeof limit === 'number' ? limit : undefined;
};

const sampleFor = (desc: JoiDescription): unknown => {
  switch (desc.type) {
    case 'object': {
      const entries = Object.entries(desc.keys ?? {});
      const output: Record<string, unknown> = {};
      for (const [key, child] of entries) {
        if (child.flags?.presence === 'required') {
          output[key] = sampleFor(child);
        }
      }
      const min = ruleNumber(desc, 'min') ?? 0;
      for (const [key, child] of entries) {
        if (Object.keys(output).length >= min) break;
        if (!(key in output)) output[key] = sampleFor(child);
      }
      if (typeof output.startTime === 'string') output.startTime = '09:00';
      if (typeof output.endTime === 'string') output.endTime = '17:00';
      if (output.modality === 'ONLINE' || output.modality === 'HYBRID') {
        output.meetingUrl = 'https://example.com/meeting';
      }
      if (output.modality === 'IN_PERSON' || output.modality === 'HYBRID') {
        output.location = 'Room 1';
      }
      if (
        desc.keys?.productProviderId &&
        desc.keys?.offers &&
        !('productProviderId' in output) &&
        !('offers' in output)
      ) {
        output.productProviderId = sampleFor(desc.keys.productProviderId);
      }
      return output;
    }
    case 'array': {
      if (!desc.items?.length) return [];
      const min = ruleNumber(desc, 'min') ?? 0;
      const count = Math.min(Math.max(min, 1), 3);
      return Array.from({ length: count }, () => sampleFor(desc.items![0]!));
    }
    case 'string': {
      const onlyValues = Array.isArray(desc.allow) ? desc.allow : [];
      if (desc.flags?.only) {
        const allowed = onlyValues.find(
          (value): value is string =>
            typeof value === 'string' && value.length > 0
        );
        if (allowed !== undefined) return allowed;
      }
      if (findRule(desc, 'email')) return 'user@example.com';
      if (findRule(desc, 'uri')) return 'https://example.com';
      if (findRule(desc, 'pattern')) {
        const pattern = String(findRule(desc, 'pattern')?.args?.regex ?? '');
        if (pattern.includes('\\d{4}')) return '2026-01';
        if (pattern.includes(':') || pattern.includes('[01]')) {
          return '09:00';
        }
        return 'a';
      }
      const min = ruleNumber(desc, 'min') ?? 1;
      const max = ruleNumber(desc, 'max');
      const length =
        max === undefined ? Math.max(1, min) : Math.min(Math.max(1, min), max);
      return 'a'.repeat(Math.max(1, length));
    }
    case 'number': {
      let value = 1;
      const min = ruleNumber(desc, 'min');
      const max = ruleNumber(desc, 'max');
      if (min !== undefined) value = Math.max(value, min);
      if (max !== undefined) value = Math.min(value, max);
      if (findRule(desc, 'sign')?.args?.sign === 'positive') {
        value = Math.max(value, 1);
      }
      if (findRule(desc, 'integer')) value = Math.trunc(value);
      return value;
    }
    case 'boolean':
      return true;
    case 'date':
      return desc.flags?.format === 'iso'
        ? '2026-01-01T00:00:00.000Z'
        : new Date('2026-01-01T00:00:00.000Z');
    default:
      return 'value';
  }
};

const invalidPayloadsFor = (desc: JoiDescription): unknown[] => {
  const payloads: unknown[] =
    desc.type === 'number'
      ? [-1, '__invalid__', null, {}, []]
      : desc.type === 'string'
        ? [123, null, {}, []]
        : [{ __invalid_key__: true }, '__invalid__', 123, null];

  if (desc.type === 'object' && desc.keys) {
    const valid = sampleFor(desc) as Record<string, unknown>;
    for (const [key, child] of Object.entries(desc.keys)) {
      if (
        child.flags?.presence !== 'required' ||
        child.flags.default !== undefined
      ) {
        continue;
      }
      const missing = { ...valid };
      delete missing[key];
      payloads.push(missing);
      payloads.push({ ...valid, [key]: { __wrong_type__: true } });
    }
  }

  if (desc.type === 'array' && desc.items?.[0]?.type === 'object') {
    const itemDesc = desc.items[0]!;
    const valid = sampleFor(desc) as unknown[];
    const first = { ...(valid[0] as Record<string, unknown>) };
    for (const [key, child] of Object.entries(itemDesc.keys ?? {})) {
      if (
        child.flags?.presence !== 'required' ||
        child.flags.default !== undefined
      ) {
        continue;
      }
      const missing = { ...first };
      delete missing[key];
      payloads.push([missing]);
      payloads.push([{ ...first, [key]: { __wrong_type__: true } }]);
    }
    payloads.push([{ __invalid_key__: true }]);
  }

  return payloads;
};

describe('Joi schemas (remaining candidates)', () => {
  it('discovers every remaining Joi schema', () => {
    expect(schemas.length).toBeGreaterThan(0);
    expect(
      schemas.some(
        ({ name }) =>
          name.startsWith('stock.') || name.startsWith('attendance.')
      )
    ).toBe(false);
  });

  it('every Joi schema validates arbitrary input without throwing', async () => {
    await fc.assert(
      fc.asyncProperty(fc.anything(), (input) => {
        for (const { schema } of schemas) {
          expect(() => schema.validate(input, validateOptions)).not.toThrow();
        }
        return true;
      })
    );
  });

  it('accepts a generated valid payload for every Joi schema', () => {
    for (const { name, schema } of schemas) {
      const desc = descriptionOf(schema);
      const valid = sampleFor(desc);
      const { error } = schema.validate(valid, validateOptions);
      expect(
        error,
        `${name}: valid sample ${JSON.stringify(valid)}`
      ).toBeUndefined();
    }
  });

  it('rejects invalid payloads for every Joi schema', () => {
    for (const { name, schema } of schemas) {
      const payloads = invalidPayloadsFor(descriptionOf(schema));
      for (const payload of payloads) {
        const { error } = schema.validate(payload, invalidValidateOptions);
        expect(
          error,
          `${name}: invalid payload ${JSON.stringify(payload)} should fail`
        ).toBeDefined();
      }
    }
  });
});
