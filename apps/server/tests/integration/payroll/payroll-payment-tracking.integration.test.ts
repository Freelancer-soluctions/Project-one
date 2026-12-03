import request from 'supertest';
import jwt from 'jsonwebtoken';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

import app from '../../../src/app.js';
import { prisma } from '../../../src/config/db.js';

const SECRET = process.env.SECRETKEY as string;
const CSRF_TOKEN = 'payroll-payment-csrf';

const tokenFor = (userId: number): string =>
  jwt.sign({ id: userId }, SECRET, {
    algorithm: 'HS256',
    expiresIn: '5m',
    issuer: 'mi-api',
    audience: 'mi-front',
  });

const suffix = `${Date.now()}`.slice(-8);
let adminId = 0;
let adminToken = '';
let employeeId = 0;
const createdPayrollIds: number[] = [];

const auth = () => ({
  Authorization: `Bearer ${adminToken}`,
  'csrf-token': CSRF_TOKEN,
  Cookie: `csrfToken=${CSRF_TOKEN}`,
});

beforeAll(async () => {
  const admin = await prisma.users.findUnique({
    where: { email: 'admin@gmail.com' },
  });
  if (!admin) throw new Error('BD de test sin sembrar: falta admin@gmail.com');
  adminId = admin.id;
  adminToken = tokenFor(admin.id);

  const position = await prisma.positions.create({
    data: { code: `PP${suffix}`, name: 'Payroll test', createdOn: new Date() },
  });
  const department = await prisma.departments.create({
    data: { code: `PD${suffix}`, name: 'Payroll test', createdOn: new Date() },
  });
  const employee = await prisma.employees.create({
    data: {
      name: 'Payroll',
      lastName: 'Tester',
      dni_hash: `pp-${suffix}`,
      dni: '12345678',
      email: `payroll-test-${suffix}@example.com`,
      startDate: new Date('2020-01-01'),
      positionId: position.id,
      departmentId: department.id,
      salary: '1000',
      salaryType: 'MONTHLY',
      createdBy: adminId,
      createdOn: new Date(),
    },
    select: { id: true },
  });
  employeeId = employee.id;
});

afterAll(async () => {
  for (const id of createdPayrollIds) {
    await prisma.payroll.deleteMany({ where: { id } });
  }
  await prisma.employees.deleteMany({ where: { id: employeeId } });
  await prisma.positions.deleteMany({ where: { code: `PP${suffix}` } });
  await prisma.departments.deleteMany({ where: { code: `PD${suffix}` } });
});

describe('payroll-payment-tracking-and-deductions (integration)', () => {
  it('unauthenticated GET /payroll returns 401', async () => {
    const res = await request(app).get('/api/v1/payroll');
    expect(res.status).toBe(401);
  });

  it('inconsistent breakdown returns 400', async () => {
    const res = await request(app).post('/api/v1/payroll').set(auth()).send({
      employeeId,
      month: 1,
      year: 2099,
      baseSalary: 1000,
      deductions: 100,
      imss: 30,
      isr: 20,
    });
    expect(res.status).toBe(400);
  });

  it('creates a payroll with DRAFT status and bonuses/breakdown', async () => {
    const res = await request(app).post('/api/v1/payroll').set(auth()).send({
      employeeId,
      month: 1,
      year: 2099,
      baseSalary: 1000,
      deductions: 50,
      imss: 30,
      isr: 20,
      bonuses: 100,
    });
    expect(res.status).toBe(201);
    const id = res.body.data.id as number;
    createdPayrollIds.push(id);
    expect(res.body.data.paymentStatus).toBe('DRAFT');
    expect(Number(res.body.data.bonuses)).toBe(100);
    expect(Number(res.body.data.imss)).toBe(30);
    expect(Number(res.body.data.isr)).toBe(20);
  });

  it('DRAFT -> PAID stamps paymentDate', async () => {
    const create = await request(app).post('/api/v1/payroll').set(auth()).send({
      employeeId,
      month: 2,
      year: 2099,
      baseSalary: 1000,
      deductions: 0,
    });
    const id = create.body.data.id as number;
    createdPayrollIds.push(id);

    const res = await request(app)
      .patch(`/api/v1/payroll/${id}/status`)
      .set(auth())
      .send({ paymentStatus: 'PAID' });
    expect(res.status).toBe(200);
    expect(res.body.data.paymentStatus).toBe('PAID');
    expect(res.body.data.paymentDate).toBeTruthy();
  });

  it('PAID -> CANCELLED is rejected with 400', async () => {
    const create = await request(app).post('/api/v1/payroll').set(auth()).send({
      employeeId,
      month: 3,
      year: 2099,
      baseSalary: 1000,
      deductions: 0,
    });
    const id = create.body.data.id as number;
    createdPayrollIds.push(id);
    await request(app)
      .patch(`/api/v1/payroll/${id}/status`)
      .set(auth())
      .send({ paymentStatus: 'PAID' });

    const res = await request(app)
      .patch(`/api/v1/payroll/${id}/status`)
      .set(auth())
      .send({ paymentStatus: 'CANCELLED' });
    expect(res.status).toBe(400);
  });
});
