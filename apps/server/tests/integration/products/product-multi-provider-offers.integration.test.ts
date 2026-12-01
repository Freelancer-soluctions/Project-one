import request from 'supertest';
import jwt from 'jsonwebtoken';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

import app from '../../../src/app.js';
import { prisma } from '../../../src/config/db.js';
import { ROLESCODES } from '../../../src/utils/constants/enums.js';

/**
 * Capability `product-multi-provider-offers` against the real database:
 * offers CRUD, duplicate provider (409), primary designation and read
 * fallback. RN-PO-001..006.
 */

const SECRET = process.env.SECRETKEY as string;
const ADMIN_EMAIL = 'multi-provider-admin@test.local';
const CATEGORY_CODE = 'MPC';
const SKU_PREFIX = 'MPO-';
const CSRF_TOKEN = 'multi-provider-integration-csrf';

let adminToken = '';
let adminId = 0;
let categoryId = 0;
let productStatusId = 0;
let primaryProviderId = 0;
let secondaryProviderId = 0;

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
  name: `Multi provider product ${sku}`,
  productCategoryId: categoryId,
  price: 10,
  cost: 5,
  productStatusId,
});

const createProduct = async (
  sku: string,
  offers: Record<string, unknown>[],
  extra: Record<string, unknown> = {}
) => {
  const response = await withCsrf(
    request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
  ).send({ ...basePayload(sku), offers, ...extra });

  expect(response.status).toBeLessThan(300);
  const saved = await prisma.products.findUnique({ where: { sku } });
  expect(saved).not.toBeNull();
  return saved!;
};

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
      name: 'Multi Provider Admin',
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

  const primaryProvider = await prisma.productProviders.upsert({
    where: { code: 'MPA' },
    update: {},
    create: {
      code: 'MPA',
      name: 'Multi Provider Alpha',
      createdBy: adminId,
      createdOn: new Date('2024-01-01T00:00:00.000Z'),
    },
  });
  primaryProviderId = primaryProvider.id;

  const secondaryProvider = await prisma.productProviders.upsert({
    where: { code: 'MPB' },
    update: {},
    create: {
      code: 'MPB',
      name: 'Multi Provider Beta',
      createdBy: adminId,
      createdOn: new Date('2024-01-01T00:00:00.000Z'),
    },
  });
  secondaryProviderId = secondaryProvider.id;

  const category = await prisma.productCategories.upsert({
    where: { code: CATEGORY_CODE },
    update: {},
    create: {
      code: CATEGORY_CODE,
      description: 'Multi provider integration category',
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
  await prisma.productCategories.deleteMany({ where: { code: CATEGORY_CODE } });
  await prisma.productProviders.deleteMany({
    where: { code: { in: ['MPA', 'MPB'] } },
  });
  await prisma.users.deleteMany({ where: { email: ADMIN_EMAIL } });
  await prisma.$disconnect();
});

describe('product multi-provider offers (integration, real DB)', () => {
  it('creates offers with the product and returns them (RN-PO-001)', async () => {
    const sku = `${SKU_PREFIX}CREATE-1`;
    const product = await createProduct(sku, [
      {
        providerId: primaryProviderId,
        price: 9.5,
        cost: 4,
        isPrimary: true,
      },
      {
        providerId: secondaryProviderId,
        price: 11,
        cost: 6,
        leadTimeDays: 3,
      },
    ]);

    expect(product.price.toString()).toBe('9.5');
    expect(product.productProviderId).toBe(primaryProviderId);

    const response = await request(app)
      .get(`/api/v1/products/${product.id}/offers`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(response.status).toBe(200);
    const offers = response.body.data as Array<{
      providerId: number;
      isPrimary: boolean;
      price: string;
      providerCode: string | null;
    }>;
    expect(offers).toHaveLength(2);
    expect(offers[0]?.isPrimary).toBe(true);
    expect(offers[0]?.providerId).toBe(primaryProviderId);
    expect(offers[0]?.providerCode).toBe('MPA');
    expect(offers[1]?.price).toBe('11');
  });

  it('rejects a duplicate provider offer with 409 (RN-PO-002)', async () => {
    const product = await createProduct(`${SKU_PREFIX}DUP-1`, [
      { providerId: primaryProviderId, price: 9, cost: 4 },
    ]);

    const response = await withCsrf(
      request(app)
        .post(`/api/v1/products/${product.id}/offers`)
        .set('Authorization', `Bearer ${adminToken}`)
    ).send({ providerId: primaryProviderId, price: 8, cost: 3 });

    expect(response.status).toBe(409);
  });

  it('keeps a single primary offer when another is designated (RN-PO-003)', async () => {
    const product = await createProduct(`${SKU_PREFIX}PRIMARY-1`, [
      { providerId: primaryProviderId, price: 9, cost: 4, isPrimary: true },
      { providerId: secondaryProviderId, price: 7, cost: 3 },
    ]);

    const secondary = await prisma.productProviderOffer.findUniqueOrThrow({
      where: {
        productId_providerId: {
          productId: product.id,
          providerId: secondaryProviderId,
        },
      },
    });

    const response = await withCsrf(
      request(app)
        .post(`/api/v1/products/${product.id}/offers/${secondary.id}/primary`)
        .set('Authorization', `Bearer ${adminToken}`)
    );

    expect(response.status).toBe(200);

    const offers = await prisma.productProviderOffer.findMany({
      where: { productId: product.id },
    });
    expect(offers.filter((offer) => offer.isPrimary)).toHaveLength(1);

    const updated = await prisma.products.findUniqueOrThrow({
      where: { id: product.id },
    });
    expect(updated.primaryOfferId).toBe(secondary.id);
    expect(updated.productProviderId).toBe(secondaryProviderId);
    expect(updated.price.toString()).toBe('7');
  });

  it('falls back to the product price when no offers exist (RN-PO-004)', async () => {
    const product = await createProduct(`${SKU_PREFIX}FALLBACK-1`, [
      { providerId: primaryProviderId, price: 9, cost: 4 },
    ]);

    const offer = await prisma.productProviderOffer.findFirstOrThrow({
      where: { productId: product.id },
    });
    const response = await withCsrf(
      request(app)
        .delete(`/api/v1/products/${product.id}/offers/${offer.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
    );
    expect(response.status).toBe(200);

    // An offer-less product falls back to its own price/cost.
    const patched = await withCsrf(
      request(app)
        .patch(`/api/v1/products/${product.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
    ).send({ price: 12, cost: 6 });
    expect(patched.status).toBeLessThan(300);

    const list = await request(app)
      .get('/api/v1/products')
      .query({ name: `Multi provider product ${product.sku}` })
      .set('Authorization', `Bearer ${adminToken}`);

    expect(list.status).toBe(200);
    const row = (
      list.body.data.dataList as Array<{
        sku: string;
        effectivePrice: string;
        effectiveCost: string;
        offerCount: number;
        primaryOfferId: number | null;
      }>
    ).find((item) => item.sku === product.sku);

    expect(row?.offerCount).toBe(0);
    expect(row?.primaryOfferId).toBeNull();
    expect(Number(row?.effectivePrice)).toBe(12);
    expect(Number(row?.effectiveCost)).toBe(6);
  });

  it('creates one primary offer from a legacy single-provider body (RN-PO-005)', async () => {
    const sku = `${SKU_PREFIX}LEGACY-1`;
    const response = await withCsrf(
      request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${adminToken}`)
    ).send({
      ...basePayload(sku),
      productProviderId: primaryProviderId,
      minOrderQuantity: 4,
      leadTimeDays: 2,
    });
    expect(response.status).toBeLessThan(300);

    const saved = await prisma.products.findUniqueOrThrow({ where: { sku } });
    const offers = await prisma.productProviderOffer.findMany({
      where: { productId: saved.id },
    });

    expect(offers).toHaveLength(1);
    expect(offers[0]?.isPrimary).toBe(true);
    expect(offers[0]?.providerId).toBe(primaryProviderId);
    expect(offers[0]?.minOrderQuantity).toBe(4);
    expect(saved.primaryOfferId).toBe(offers[0]?.id);
  });

  it('filters products by any provider with an offer', async () => {
    const sku = `${SKU_PREFIX}FILTER-1`;
    await createProduct(sku, [
      { providerId: primaryProviderId, price: 9, cost: 4, isPrimary: true },
      { providerId: secondaryProviderId, price: 8, cost: 3 },
    ]);

    const response = await request(app)
      .get('/api/v1/products')
      .query({ productProviderCode: 'MPB' })
      .set('Authorization', `Bearer ${adminToken}`);

    expect(response.status).toBe(200);
    const skus = (response.body.data.dataList as Array<{ sku: string }>).map(
      (item) => item.sku
    );
    expect(skus).toContain(sku);
    expect(response.body.data.total).toBeGreaterThanOrEqual(1);
  });

  it('rejects unauthenticated access to the offer endpoints (RN-PO-006)', async () => {
    const list = await request(app).get('/api/v1/products/1/offers');
    expect(list.status).toBe(401);

    const create = await withCsrf(
      request(app).post('/api/v1/products/1/offers')
    ).send({ providerId: primaryProviderId, price: 1, cost: 1 });
    expect(create.status).toBe(401);

    const remove = await withCsrf(
      request(app).delete('/api/v1/products/1/offers/1')
    );
    expect(remove.status).toBe(401);
  });
});
