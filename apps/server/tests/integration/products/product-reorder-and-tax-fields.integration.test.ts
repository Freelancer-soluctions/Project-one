import request from 'supertest';
import jwt from 'jsonwebtoken';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

import app from '../../../src/app.js';
import { prisma } from '../../../src/config/db.js';
import { ROLESCODES } from '../../../src/utils/constants/enums.js';

/**
 * Capability `product-reorder-and-tax-fields` against the real database:
 * minOrderQuantity (supplier MOQ), leadTimeDays (supplier lead time) and
 * taxRate (nullable Decimal(5,2), not applied to totals). RN-PR-001..006.
 */

const SECRET = process.env.SECRETKEY as string;
const ADMIN_EMAIL = 'reorder-tax-admin@test.local';
const PROVIDER_NAME = 'Reorder Tax Integration Provider';
const CATEGORY_CODE = 'RTX';
const SKU_PREFIX = 'RTX-';
const CSRF_TOKEN = 'reorder-tax-integration-csrf';

let adminToken = '';
let adminId = 0;
let providerId = 0;
let categoryId = 0;
let productStatusId = 0;

const withCsrf = <T extends { set: (f: string, v: string) => T }>(req: T): T =>
  req.set('Cookie', `csrfToken=${CSRF_TOKEN}`).set('csrf-token', CSRF_TOKEN);

const tokenFor = (userId: number): string =>
  jwt.sign({ id: userId }, SECRET, {
    algorithm: 'HS256',
    expiresIn: '5m',
    issuer: 'mi-api',
    audience: 'mi-front',
  });

const basePayload = (sku: string) => ({
  sku,
  name: `Reorder product ${sku}`,
  productCategoryId: categoryId,
  productProviderId: providerId,
  price: 10,
  cost: 5,
  productStatusId,
});

beforeAll(async () => {
  const role = await prisma.roles.findUnique({
    where: { code: ROLESCODES.ADMIN },
  });
  const status = await prisma.userStatus.findFirst();
  if (!role || !status) {
    throw new Error('Test DB is not seeded: missing roles/userStatus');
  }
  const admin = await prisma.users.upsert({
    where: { email: ADMIN_EMAIL },
    update: {},
    create: {
      name: 'Reorder Tax Admin',
      email: ADMIN_EMAIL,
      password: 'not-a-real-login',
      birthday: new Date('1990-01-01T00:00:00.000Z'),
      socialSecurity: '000000000',
      state: 'N/A',
      telephone: '0000000000',
      zipcode: '00000',
      roleId: role.id,
      statusId: status.id,
      lastUpdatedBy: 1,
      startDate: new Date('2024-01-01T00:00:00.000Z'),
    },
  });
  adminId = admin.id;
  adminToken = tokenFor(adminId);

  const provider = await prisma.productProviders.upsert({
    where: { name: PROVIDER_NAME },
    update: {},
    create: {
      code: 'RTP',
      name: PROVIDER_NAME,
      createdBy: adminId,
      createdOn: new Date('2024-01-01T00:00:00.000Z'),
    },
  });
  providerId = provider.id;

  const category = await prisma.productCategories.upsert({
    where: { code: CATEGORY_CODE },
    update: {},
    create: {
      code: CATEGORY_CODE,
      description: 'Reorder tax integration category',
      createdOn: new Date('2024-01-01T00:00:00.000Z'),
    },
  });
  categoryId = category.id;

  const productStatus = await prisma.productStatus.findFirst();
  if (!productStatus) {
    throw new Error('Test DB is not seeded: missing productStatus');
  }
  productStatusId = productStatus.id;
});

afterAll(async () => {
  await prisma.stock.deleteMany({
    where: { product: { sku: { startsWith: SKU_PREFIX } } },
  });
  await prisma.products.deleteMany({
    where: { sku: { startsWith: SKU_PREFIX } },
  });
  await prisma.productCategories.deleteMany({
    where: { code: CATEGORY_CODE },
  });
  await prisma.productProviders.deleteMany({
    where: { name: PROVIDER_NAME },
  });
  await prisma.users.deleteMany({ where: { email: ADMIN_EMAIL } });
  await prisma.$disconnect();
});

describe('product reorder and tax fields (integration, real DB)', () => {
  it('persists minOrderQuantity and leadTimeDays on create (RN-PR-001, RN-PR-003)', async () => {
    const sku = `${SKU_PREFIX}REORDER-1`;
    const response = await withCsrf(
      request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${adminToken}`)
    ).send({ ...basePayload(sku), minOrderQuantity: 12, leadTimeDays: 7 });

    expect(response.status).toBeGreaterThanOrEqual(200);
    expect(response.status).toBeLessThan(300);

    const saved = await prisma.products.findUnique({ where: { sku } });
    expect(saved).not.toBeNull();
    expect(saved?.minOrderQuantity).toBe(12);
    expect(saved?.leadTimeDays).toBe(7);
  });

  it('persists taxRate with 2 decimals on create (RN-PR-004)', async () => {
    const sku = `${SKU_PREFIX}TAX-1`;
    const response = await withCsrf(
      request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${adminToken}`)
    ).send({ ...basePayload(sku), taxRate: 16.5 });

    expect(response.status).toBeLessThan(300);
    const saved = await prisma.products.findUnique({ where: { sku } });
    expect(saved?.taxRate?.toString()).toBe('16.5');
  });

  it('keeps the three new fields null when omitted (nullable, RN-PR-001..004)', async () => {
    const sku = `${SKU_PREFIX}NULLS-1`;
    const response = await withCsrf(
      request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${adminToken}`)
    ).send(basePayload(sku));

    expect(response.status).toBeLessThan(300);
    const saved = await prisma.products.findUnique({ where: { sku } });
    expect(saved?.minOrderQuantity).toBeNull();
    expect(saved?.leadTimeDays).toBeNull();
    expect(Number(saved?.taxRate)).toBe(0);
  });

  it('rejects a negative minOrderQuantity with 400 (RN-PR-002)', async () => {
    const response = await withCsrf(
      request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${adminToken}`)
    ).send({ ...basePayload(`${SKU_PREFIX}NEG-MOQ`), minOrderQuantity: -1 });

    expect(response.status).toBe(400);
  });

  it('rejects a negative leadTimeDays with 400 (RN-PR-003 range)', async () => {
    const response = await withCsrf(
      request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${adminToken}`)
    ).send({ ...basePayload(`${SKU_PREFIX}NEG-LT`), leadTimeDays: -3 });

    expect(response.status).toBe(400);
  });

  it.each([
    ['above 100', 101],
    ['below 0', -0.01],
    ['with 3 decimals', 12.345],
  ])('rejects taxRate %s with 400 (RN-PR-005)', async (_label, taxRate) => {
    const response = await withCsrf(
      request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${adminToken}`)
    ).send({ ...basePayload(`${SKU_PREFIX}TAX-BAD-${taxRate}`), taxRate });

    expect(response.status).toBe(400);
  });

  it('updates the new fields with PATCH and accepts null to clear them', async () => {
    const sku = `${SKU_PREFIX}PATCH-1`;
    await withCsrf(
      request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${adminToken}`)
    ).send({ ...basePayload(sku), minOrderQuantity: 5, leadTimeDays: 2 });
    const created = await prisma.products.findUnique({ where: { sku } });
    expect(created).not.toBeNull();

    const patched = await withCsrf(
      request(app)
        .patch(`/api/v1/products/${created?.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
    ).send({ minOrderQuantity: 20, leadTimeDays: null, taxRate: 0 });

    expect(patched.status).toBeLessThan(300);
    const saved = await prisma.products.findUnique({ where: { sku } });
    expect(saved?.minOrderQuantity).toBe(20);
    expect(saved?.leadTimeDays).toBeNull();
    expect(saved?.taxRate?.toString()).toBe('0');
  });

  it('returns the new fields in the product list (RN-PR-001 persisted and returned)', async () => {
    const sku = `${SKU_PREFIX}LIST-1`;
    await withCsrf(
      request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${adminToken}`)
    ).send({
      ...basePayload(sku),
      minOrderQuantity: 9,
      leadTimeDays: 4,
      taxRate: 21,
    });

    const response = await request(app)
      .get('/api/v1/products')
      .query({ name: `Reorder product ${sku}` })
      .set('Authorization', `Bearer ${adminToken}`);

    expect(response.status).toBe(200);
    const body = JSON.stringify(response.body);
    expect(body).toContain('"minOrderQuantity":9');
    expect(body).toContain('"leadTimeDays":4');
    expect(body).toContain('"taxRate":"21"');
  });

  it('rejects unauthenticated requests with 401 (RN-PR-006)', async () => {
    const list = await request(app).get('/api/v1/products');
    expect(list.status).toBe(401);

    const create = await withCsrf(request(app).post('/api/v1/products')).send(
      basePayload(`${SKU_PREFIX}NOAUTH`)
    );
    expect(create.status).toBe(401);
  });
});
