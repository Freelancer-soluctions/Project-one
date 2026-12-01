import request from 'supertest';
import jwt from 'jsonwebtoken';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

import app from '../../../src/app.js';
import { prisma } from '../../../src/config/db.js';

/**
 * employee-user-linkage — integración contra la BD real:
 *
 *  - link de un empleado a un usuario existente (RN-EU-001) y 409 si el
 *    usuario ya está vinculado a otro empleado (RN-EU-003)
 *  - unlink deja `userId` en null (RN-EU-002)
 *  - `POST /employees/:id/create-account` crea el usuario, lo vincula, no
 *    devuelve `password` (RN-EU-009) y da 409 con email en uso (RN-EU-010)
 *  - `/employees/me` devuelve el empleado del token (RN-EU-005) o 404 (RN-EU-006)
 *  - sin `canLinkEmployeeUser` → 403 (RN-EU-008/011); sin token → 401 (RN-EU-007)
 *
 * Usa los usuarios sembrados admin@gmail.com (ADMIN) y user2@gmail.com (USER).
 */

const SECRET = process.env.SECRETKEY as string;
const CSRF_TOKEN = 'employee-user-linkage-csrf';
const suffix = `${Date.now()}`.slice(-8);

const tokenFor = (userId: number): string =>
  jwt.sign({ id: userId }, SECRET, {
    algorithm: 'HS256',
    expiresIn: '5m',
    issuer: 'mi-api',
    audience: 'mi-front',
  });

const authAs = (token: string) => ({
  Authorization: `Bearer ${token}`,
  'csrf-token': CSRF_TOKEN,
  Cookie: `csrfToken=${CSRF_TOKEN}`,
});

let adminId = 0;
let userId = 0;
let adminAuth: Record<string, string> = {};
let userAuth: Record<string, string> = {};
let positionId = 0;
let departmentId = 0;
const employeeIds: number[] = [];
const createdUserIds: number[] = [];

const createEmployee = async (email: string): Promise<number> => {
  const employee = await prisma.employees.create({
    data: {
      name: 'Link',
      lastName: 'Tester',
      dni_hash: `eu-${suffix}-${employeeIds.length + 1}`,
      dni: `${suffix}${employeeIds.length + 1}`.slice(-8),
      email,
      startDate: new Date('2020-01-01'),
      positionId,
      departmentId,
      salary: '1000',
      createdBy: adminId,
      createdOn: new Date(),
    },
    select: { id: true },
  });
  employeeIds.push(employee.id);
  return employee.id;
};

beforeAll(async () => {
  const admin = await prisma.users.findUnique({
    where: { email: 'admin@gmail.com' },
  });
  const user = await prisma.users.findUnique({
    where: { email: 'user2@gmail.com' },
  });
  if (!admin || !user)
    throw new Error('BD de test sin sembrar (admin / user2)');

  adminId = admin.id;
  userId = user.id;
  adminAuth = authAs(tokenFor(adminId));
  userAuth = authAs(tokenFor(userId));

  const position = await prisma.positions.create({
    data: { code: `EU${suffix}`, name: 'Employee link', createdOn: new Date() },
  });
  const department = await prisma.departments.create({
    data: { code: `UF${suffix}`, name: 'Employee link', createdOn: new Date() },
  });
  positionId = position.id;
  departmentId = department.id;
});

afterAll(async () => {
  if (employeeIds.length) {
    // Suelta cualquier vínculo que un test fallido haya dejado en user2 para
    // no contaminar ejecuciones posteriores.
    await prisma.employees.updateMany({
      where: { id: { in: employeeIds } },
      data: { userId: null },
    });
    // Otras suites (devengo de vacaciones) pueden crear dependientes para
    // cualquier empleado mientras este test corre; sin borrarlos el FK bloquea.
    await prisma.vacationBalance.deleteMany({
      where: { employeeId: { in: employeeIds } },
    });
    await prisma.employees.deleteMany({ where: { id: { in: employeeIds } } });
  }
  if (createdUserIds.length) {
    await prisma.userPermits.deleteMany({
      where: { userId: { in: createdUserIds } },
    });
    await prisma.users.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  if (positionId) {
    await prisma.positions.deleteMany({ where: { id: positionId } });
  }
  if (departmentId) {
    await prisma.departments.deleteMany({ where: { id: departmentId } });
  }
});

describe('employee-user-linkage', () => {
  it('links, rejects a second employee and unlinks (RN-EU-001/002/003)', async () => {
    const linkedEmployee = await createEmployee(
      `eu-link-${suffix}@example.com`
    );
    const otherEmployee = await createEmployee(
      `eu-other-${suffix}@example.com`
    );

    const link = await request(app)
      .post(`/api/v1/employees/${linkedEmployee}/link`)
      .set(adminAuth)
      .send({ userId });
    expect(link.status).toBe(200);
    expect(link.body.data.userId).toBe(userId);
    expect(link.body.data.user).toMatchObject({ id: userId });
    expect(link.body.data.user.password).toBeUndefined();

    const conflict = await request(app)
      .post(`/api/v1/employees/${otherEmployee}/link`)
      .set(adminAuth)
      .send({ userId });
    expect(conflict.status).toBe(409);

    const unlink = await request(app)
      .delete(`/api/v1/employees/${linkedEmployee}/link`)
      .set(adminAuth);
    expect(unlink.status).toBe(200);
    expect(unlink.body.data.userId).toBeNull();
  });

  it('creates an account without leaking the password (RN-EU-009/010)', async () => {
    const employeeId = await createEmployee(`eu-account-${suffix}@example.com`);

    const created = await request(app)
      .post(`/api/v1/employees/${employeeId}/create-account`)
      .set(adminAuth)
      .send({ password: 'Str0ngPass!123', roleId: 2 });

    expect(created.status).toBe(201);
    expect(created.body.data.password).toBeUndefined();
    expect(created.body.data.email).toBe(`eu-account-${suffix}@example.com`);
    createdUserIds.push(created.body.data.id);

    const employee = await prisma.employees.findUnique({
      where: { id: employeeId },
    });
    expect(employee?.userId).toBe(created.body.data.id);

    const stored = await prisma.users.findUnique({
      where: { id: created.body.data.id },
    });
    expect(stored?.password).not.toBe('Str0ngPass!123');

    // Email ya en uso: usuario dedicado (email único por ejecución, para no
    // colisionar con filas que deje una ejecución fallida previa).
    const duplicateEmail = `eu-dup-${suffix}@example.com`;
    const duplicateUser = await prisma.users.create({
      data: {
        name: 'Duplicate Email',
        email: duplicateEmail,
        password: 'x',
        birthday: new Date('1990-01-01'),
        roleId: 2,
        statusId: 1,
        socialSecurity: '1',
        startDate: new Date('2020-01-01'),
        state: '',
        telephone: '',
        zipcode: '',
        lastUpdatedBy: adminId,
      },
    });
    createdUserIds.push(duplicateUser.id);

    const duplicateEmployee = await createEmployee(duplicateEmail);
    const duplicate = await request(app)
      .post(`/api/v1/employees/${duplicateEmployee}/create-account`)
      .set(adminAuth)
      .send({ password: 'Str0ngPass!123', roleId: 2 });
    expect(duplicate.status).toBe(409);
  });

  it('serves /employees/me for the linked user (RN-EU-005/006)', async () => {
    const noLink = await request(app).get('/api/v1/employees/me').set(userAuth);
    expect(noLink.status).toBe(404);

    const employeeId = await createEmployee(`eu-me-${suffix}@example.com`);
    await request(app)
      .post(`/api/v1/employees/${employeeId}/link`)
      .set(adminAuth)
      .send({ userId });

    const me = await request(app).get('/api/v1/employees/me').set(userAuth);
    expect(me.status).toBe(200);
    expect(me.body.data.id).toBe(employeeId);

    await request(app)
      .delete(`/api/v1/employees/${employeeId}/link`)
      .set(adminAuth);
  });

  it('lets a MANAGER with canLinkEmployeeUser link (RN-EU-008)', async () => {
    const managerRole = await prisma.roles.findUnique({
      where: { code: 'C03' },
    });
    const permission = await prisma.permissions.findUnique({
      where: { code: 'canLinkEmployeeUser' },
    });
    if (!managerRole || !permission) {
      throw new Error(
        'Faltan rol MANAGER o permiso canLinkEmployeeUser sembrados'
      );
    }

    const manager = await prisma.users.create({
      data: {
        name: 'Manager Link',
        email: `eu-manager-${suffix}@example.com`,
        password: 'x',
        birthday: new Date('1990-01-01'),
        roleId: managerRole.id,
        statusId: 1,
        socialSecurity: '1',
        startDate: new Date('2020-01-01'),
        state: '',
        telephone: '',
        zipcode: '',
        lastUpdatedBy: adminId,
      },
    });
    createdUserIds.push(manager.id);
    const grant = await prisma.userPermits.create({
      data: { userId: manager.id, permissionId: permission.id },
    });

    const employeeId = await createEmployee(`eu-manager-${suffix}@example.com`);
    const managerAuth = authAs(tokenFor(manager.id));

    const allowed = await request(app)
      .post(`/api/v1/employees/${employeeId}/link`)
      .set(managerAuth)
      .send({ userId });
    expect(allowed.status).toBe(200);

    // Revocar el permiso cierra el acceso otra vez.
    await prisma.userPermits.delete({ where: { id: grant.id } });
    const denied = await request(app)
      .delete(`/api/v1/employees/${employeeId}/link`)
      .set(managerAuth);
    expect(denied.status).toBe(403);

    // Deja user2 libre para el resto de tests del archivo.
    await request(app)
      .delete(`/api/v1/employees/${employeeId}/link`)
      .set(adminAuth);
  });

  it('filters the employee list by account linkage', async () => {
    const unlinkedEmail = `eu-filter-a-${suffix}@example.com`;
    const linkedEmail = `eu-filter-b-${suffix}@example.com`;
    const unlinkedId = await createEmployee(unlinkedEmail);
    const linkedId = await createEmployee(linkedEmail);
    // Se vincula al admin (no a user2, que el test de MANAGER deja vinculado).
    await request(app)
      .post(`/api/v1/employees/${linkedId}/link`)
      .set(adminAuth)
      .send({ userId: adminId });

    const listFor = async (email: string, hasAccount: 'true' | 'false') => {
      const res = await request(app)
        .get('/api/v1/employees')
        .query({ page: 1, limit: 100, email, hasAccount })
        .set(adminAuth);
      expect(res.status).toBe(200);
      return res.body.data.dataList.map((row: { id: number }) => row.id);
    };

    expect(await listFor(linkedEmail, 'true')).toEqual([linkedId]);
    expect(await listFor(linkedEmail, 'false')).toEqual([]);
    expect(await listFor(unlinkedEmail, 'false')).toEqual([unlinkedId]);
    expect(await listFor(unlinkedEmail, 'true')).toEqual([]);

    await request(app)
      .delete(`/api/v1/employees/${linkedId}/link`)
      .set(adminAuth);
  });

  it('rejects unauthorized callers (RN-EU-007/008/011)', async () => {
    const employeeId = await createEmployee(`eu-auth-${suffix}@example.com`);

    const forbiddenLink = await request(app)
      .post(`/api/v1/employees/${employeeId}/link`)
      .set(userAuth)
      .send({ userId: adminId });
    expect(forbiddenLink.status).toBe(403);

    const forbiddenAccount = await request(app)
      .post(`/api/v1/employees/${employeeId}/create-account`)
      .set(userAuth)
      .send({ password: 'Str0ngPass!123', roleId: 2 });
    expect(forbiddenAccount.status).toBe(403);

    const unauthenticated = await request(app).get('/api/v1/employees/me');
    expect(unauthenticated.status).toBe(401);
  });

  it('does not leak encrypted employee fields through /me (RN-EU-005)', async () => {
    const employeeId = await createEmployee(`eu-me-safe-${suffix}@example.com`);

    await request(app)
      .post(`/api/v1/employees/${employeeId}/link`)
      .set(adminAuth)
      .send({ userId });

    const me = await request(app).get('/api/v1/employees/me').set(userAuth);

    expect(me.status).toBe(200);
    expect(me.body.data.id).toBe(employeeId);
    expect(me.body.data.salary).toBeUndefined();
    expect(me.body.data.dni).toBeUndefined();
    expect(me.body.data.dni_hash).toBeUndefined();
    expect(me.body.data.socialSecurity).toBeUndefined();
    expect(me.body.data.document).toBeUndefined();

    await request(app)
      .delete(`/api/v1/employees/${employeeId}/link`)
      .set(adminAuth);
  });

  it('rejects ADMIN role assignment by a non-admin caller (RN-EU-012)', async () => {
    const adminRole = await prisma.roles.findUnique({
      where: { code: 'C01' },
    });
    const managerRole = await prisma.roles.findUnique({
      where: { code: 'C03' },
    });
    const permission = await prisma.permissions.findUnique({
      where: { code: 'canLinkEmployeeUser' },
    });
    if (!adminRole || !managerRole || !permission) {
      throw new Error('Faltan roles/permiso sembrados');
    }

    const manager = await prisma.users.create({
      data: {
        name: 'Manager Account',
        email: `eu-manager-account-${suffix}@example.com`,
        password: 'x',
        birthday: new Date('1990-01-01'),
        roleId: managerRole.id,
        statusId: 1,
        socialSecurity: '1',
        startDate: new Date('2020-01-01'),
        state: '',
        telephone: '',
        zipcode: '',
        lastUpdatedBy: adminId,
      },
    });
    createdUserIds.push(manager.id);
    const grant = await prisma.userPermits.create({
      data: { userId: manager.id, permissionId: permission.id },
    });

    const employeeId = await createEmployee(
      `eu-admin-role-${suffix}@example.com`
    );
    const managerAuth = authAs(tokenFor(manager.id));

    const forbidden = await request(app)
      .post(`/api/v1/employees/${employeeId}/create-account`)
      .set(managerAuth)
      .send({ password: 'Str0ngPass!123', roleId: adminRole.id });

    expect(forbidden.status).toBe(403);

    const storedUser = await prisma.users.findUnique({
      where: { email: `eu-admin-role-${suffix}@example.com` },
    });
    expect(storedUser).toBeNull();

    await prisma.userPermits.delete({ where: { id: grant.id } });
    await request(app)
      .delete(`/api/v1/employees/${employeeId}/link`)
      .set(adminAuth);
  });

  it('returns account options for authorized callers', async () => {
    const authorized = await request(app)
      .get('/api/v1/employees/account-options')
      .set(adminAuth);

    expect(authorized.status).toBe(200);
    expect(Array.isArray(authorized.body.data.users)).toBe(true);
    expect(Array.isArray(authorized.body.data.roles)).toBe(true);
    expect(
      authorized.body.data.users.every(
        (user: { password?: string }) => user.password === undefined
      )
    ).toBe(true);

    const forbidden = await request(app)
      .get('/api/v1/employees/account-options')
      .set(userAuth);
    expect(forbidden.status).toBe(403);

    const unauthenticated = await request(app).get(
      '/api/v1/employees/account-options'
    );
    expect(unauthenticated.status).toBe(401);
  });
});
