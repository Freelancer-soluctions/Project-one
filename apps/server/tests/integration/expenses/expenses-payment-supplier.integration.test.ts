import request from 'supertest';
import jwt from 'jsonwebtoken';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

import app from '../../../src/app.js';
import { prisma } from '../../../src/config/db.js';

/**
 * expenses-payment-supplier-receipt-decimal — integration against the real test DB.
 *
 *  - RN-EX-001 total stored as Decimal(18,2), half-up
 *  - RN-EX-002 paymentMethod persisted and returned
 *  - RN-EX-003 / RN-EX-004 supplier (providerId) persisted; unknown id → 400
 *  - RN-EX-005 / RN-EX-007 receiptUrl persisted; non-URL → 400
 *  - RN-EX-006 unauthenticated → 401
 */

const SECRET = process.env.SECRETKEY as string;

const tokenFor = (userId: number): string =>
  jwt.sign({ id: userId }, SECRET, {
    algorithm: 'HS256',
    expiresIn: '5m',
    issuer: 'mi-api',
    audience: 'mi-front',
  });

const suffix = `${Date.now()}`;
// productProviders.code is VarChar(3) and unique
const providerCode = `E${suffix.slice(-2)}`;
const providerName = `Expense Provider ${suffix}`;

let adminToken = '';
let adminId = 0;
let providerId = 0;
const createdExpenseIds: number[] = [];

const CSRF_TOKEN = 'expenses-csrf';
const auth = () => ({
  Authorization: `Bearer ${adminToken}`,
  'csrf-token': CSRF_TOKEN,
  Cookie: `csrfToken=${CSRF_TOKEN}`,
});

beforeAll(async () => {
  const admin = await prisma.users.findUnique({
    where: { email: 'admin@gmail.com' },
  });
  if (!admin) {
    throw new Error(
      'BD de test sin sembrar: falta admin@gmail.com (tests/setupGlobal.ts)'
    );
  }
  adminId = admin.id;
  adminToken = tokenFor(admin.id);

  const provider = await prisma.productProviders.create({
    data: {
      code: providerCode,
      name: providerName,
      createdOn: new Date(),
      createdBy: adminId,
    },
  });
  providerId = provider.id;
});

afterAll(async () => {
  if (createdExpenseIds.length) {
    await prisma.expenses.deleteMany({
      where: { id: { in: createdExpenseIds } },
    });
  }
  await prisma.productProviders.deleteMany({ where: { code: providerCode } });
});

const baseBody = {
  description: 'Alquiler de prueba',
  category: 'RENTAL',
};

describe('expenses — authorization', () => {
  it('rejects unauthenticated access with 401 (RN-EX-006)', async () => {
    const res = await request(app).get('/api/v1/expenses');
    expect(res.status).toBe(401);
  });
});

describe('expenses — decimal total (RN-EX-001)', () => {
  it('stores total rounded half-up to 2 decimals and returns it as a decimal string', async () => {
    const res = await request(app)
      .post('/api/v1/expenses')
      .set(auth())
      .send({ ...baseBody, total: 10.123 });

    expect(res.status).toBe(201);
    expect(res.body.data.total).toBe('10.12');
    createdExpenseIds.push(res.body.data.id);
  });

  it('rounds half-up on update (10.125 → 10.13)', async () => {
    const created = await request(app)
      .post('/api/v1/expenses')
      .set(auth())
      .send({ ...baseBody, total: 1 });
    createdExpenseIds.push(created.body.data.id);

    const res = await request(app)
      .patch(`/api/v1/expenses/${created.body.data.id}`)
      .set(auth())
      .send({ total: 10.125 });

    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe('10.13');
  });
});

describe('expenses — payment method, supplier, receipt (RN-EX-002..005)', () => {
  it('persists paymentMethod, supplier and receiptUrl and returns them', async () => {
    const res = await request(app)
      .post('/api/v1/expenses')
      .set(auth())
      .send({
        ...baseBody,
        total: 250,
        paymentMethod: 'TRANSFER',
        providerId,
        receiptUrl: 'https://files.example.com/receipts/123.pdf',
      });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      paymentMethod: 'TRANSFER',
      providerId,
      receiptUrl: 'https://files.example.com/receipts/123.pdf',
    });
    createdExpenseIds.push(res.body.data.id);
  });

  it('returns the supplier name in the list (raw SQL join)', async () => {
    const created = await request(app)
      .post('/api/v1/expenses')
      .set(auth())
      .send({ ...baseBody, total: 5, providerId });
    createdExpenseIds.push(created.body.data.id);

    const res = await request(app)
      .get('/api/v1/expenses')
      .query({ limit: 100 })
      .set(auth());

    expect(res.status).toBe(200);
    const row = (
      res.body.data.dataList as Array<{ id: number; providerName: string }>
    ).find((r) => r.id === created.body.data.id);
    expect(row?.providerName).toBe(providerName);
  });

  it('rejects an unknown providerId with 400 (RN-EX-004)', async () => {
    const res = await request(app)
      .post('/api/v1/expenses')
      .set(auth())
      .send({ ...baseBody, total: 5, providerId: 99999999 });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Provider not found/i);
  });

  it('rejects a non-URL receiptUrl with 400 (RN-EX-007)', async () => {
    const res = await request(app)
      .post('/api/v1/expenses')
      .set(auth())
      .send({ ...baseBody, total: 5, receiptUrl: 'not a url' });

    expect(res.status).toBe(400);
  });

  it('rejects an unknown paymentMethod with 400', async () => {
    const res = await request(app)
      .post('/api/v1/expenses')
      .set(auth())
      .send({ ...baseBody, total: 5, paymentMethod: 'BITCOIN' });

    expect(res.status).toBe(400);
  });

  it('removes the phantom status filter (latent bug, task 2.3)', async () => {
    const res = await request(app)
      .get('/api/v1/expenses')
      .query({ status: 'PAID' })
      .set(auth());

    expect(res.status).toBe(400);
  });
});

describe('expenses — supplier FK restrict', () => {
  it('rejects deleting a provider still referenced by an expense with 409', async () => {
    const created = await request(app)
      .post('/api/v1/expenses')
      .set(auth())
      .send({ ...baseBody, total: 5, providerId });
    createdExpenseIds.push(created.body.data.id);

    const res = await request(app)
      .delete(`/api/v1/providers/${providerId}`)
      .set(auth());

    expect(res.status).toBe(409);
    const stillThere = await prisma.productProviders.count({
      where: { id: providerId },
    });
    expect(stillThere).toBe(1);
  });
});
