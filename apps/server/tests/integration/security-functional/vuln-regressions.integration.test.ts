import request from 'supertest';
import jwt from 'jsonwebtoken';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

import app from '../../../src/app.js';
import { prisma } from '../../../src/config/db.js';
import { PERMISSIONCODES } from '../../../src/utils/constants/enums.js';

/**
 * Regresión por vulnerabilidad corregida — SSDF PW.8.2 (change
 * `ci-security-functional`, tasks 2.1/2.2).
 *
 * Convención: cada vulnerabilidad corregida añade un test aquí con el ID de
 * tracking en el nombre/comentario (issue del tracker o change que la corrigió).
 * El test debe fallar si la vulnerabilidad reaparece; no se borra al cerrar el
 * issue, se queda como red de seguridad permanente.
 *
 * Tests incluidos:
 *   - `server-fix-role-permits-authorization`: un no-ADMIN con el permiso
 *     asignado recibía 403 porque el middleware leía `rolePermits` en vez de
 *     `permits`. El DAO devuelve `permits`.
 *   - `server-restore-helmet-middleware` (follow-up B2): CSRF sigue exigiendo
 *     cookie+header en métodos no-GET (salvo rutas excluidas como auth).
 */

const SECRET = process.env.SECRETKEY as string;
const EMAIL = 'security-functional-regression@test.local';

const tokenFor = (userId: number): string =>
  jwt.sign({ id: userId }, SECRET, {
    algorithm: 'HS256',
    expiresIn: '5m',
    issuer: 'mi-api',
    audience: 'mi-front',
  });

let fixtureId = 0;
let adminId = 0;

beforeAll(async () => {
  const admin = await prisma.users.findUniqueOrThrow({
    where: { email: 'admin@gmail.com' },
  });
  const template = await prisma.users.findUniqueOrThrow({
    where: { email: 'user2@gmail.com' },
  });
  const userRole = await prisma.roles.findUniqueOrThrow({
    where: { code: 'C02' },
  });
  const permission = await prisma.permissions.findUniqueOrThrow({
    where: { code: PERMISSIONCODES.canViewEvents },
  });

  adminId = admin.id;
  const fixture = await prisma.users.upsert({
    where: { email: EMAIL },
    update: { roleId: userRole.id },
    create: {
      name: 'security-regression',
      email: EMAIL,
      password: template.password,
      birthday: template.birthday,
      lastUpdatedBy: template.lastUpdatedBy,
      roleId: userRole.id,
      socialSecurity: 'SF-regression',
      startDate: template.startDate,
      state: template.state,
      statusId: template.statusId,
      telephone: '3000000001',
      zipcode: '000000001',
    },
  });
  fixtureId = fixture.id;
  await prisma.userPermits.upsert({
    where: {
      userId_permissionId: {
        userId: fixtureId,
        permissionId: permission.id,
      },
    },
    update: {},
    create: { userId: fixtureId, permissionId: permission.id },
  });
});

afterAll(async () => {
  await prisma.userPermits.deleteMany({ where: { userId: fixtureId } });
  await prisma.users.deleteMany({ where: { id: fixtureId } });
  await prisma.$disconnect();
});

describe('security-functional: regresiones PW.8.2', () => {
  it('fix server-fix-role-permits-authorization: USER con permiso recibe 200, no 403', async () => {
    const response = await request(app)
      .get('/api/v1/events')
      .set('Authorization', `Bearer ${tokenFor(fixtureId)}`);
    expect(response.status).toBe(200);
  });

  it('fix server-restore-helmet-middleware: POST no-GET sin CSRF sigue en 403', async () => {
    const response = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokenFor(adminId)}`)
      .send({});
    expect(response.status).toBe(403);
    expect(String(response.body.message)).toMatch(/CSRF/i);
  });
});
