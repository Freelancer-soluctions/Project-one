import request from 'supertest';
import jwt from 'jsonwebtoken';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

import app from '../../../src/app.js';
import { prisma } from '../../../src/config/db.js';
import {
  ROLESCODES,
  PERMISSIONCODES,
} from '../../../src/utils/constants/enums.js';

/**
 * Security functional — matriz de autorización rol × endpoint × código
 * (change `ci-security-functional`, tasks 1.1/1.2, spec "Matriz de
 * autorización").
 *
 * Cubre OWASP A01:2025 / API5:2023 BFLA contra la API real con BD real:
 *   - 401 sin credencial (autenticación),
 *   - 403 con sesión válida sin permiso o rol no permitido (autorización),
 *   - 200 para el rol/permiso correcto.
 *
 * Los usuarios fixture son propios de esta suite (no se reutilizan admin ni
 * user2, compartidos con otras suites de integration) y se limpian en
 * `afterAll`.
 */

const SECRET = process.env.SECRETKEY as string;

const tokenFor = (userId: number): string =>
  jwt.sign({ id: userId }, SECRET, {
    algorithm: 'HS256',
    expiresIn: '5m',
    issuer: 'mi-api',
    audience: 'mi-front',
  });

const USER_FIXTURE = 'security-functional-user@test.local';
const MANAGER_FIXTURE = 'security-functional-manager@test.local';

let adminId = 0;
let userFixtureId = 0;
let managerFixtureId = 0;
let canViewEventsId = 0;
let canViewUserId = 0;

async function createFixture(
  email: string,
  roleId: number,
  templateId: number
): Promise<number> {
  // Reutiliza el hash de password de un usuario sembrado: estos fixtures solo
  // se usan con JWT firmado, nunca hacen login.
  const template = await prisma.users.findUniqueOrThrow({
    where: { id: templateId },
  });
  const user = await prisma.users.upsert({
    where: { email },
    update: { roleId },
    create: {
      name: email.split('@')[0],
      email,
      password: template.password,
      birthday: template.birthday,
      lastUpdatedBy: template.lastUpdatedBy,
      roleId,
      socialSecurity: `SF-${roleId}-${email}`,
      startDate: template.startDate,
      state: template.state,
      statusId: template.statusId,
      telephone: '3000000000',
      zipcode: '000000000',
    },
  });
  return user.id;
}

async function grant(userId: number, permissionId: number): Promise<void> {
  await prisma.userPermits.upsert({
    where: { userId_permissionId: { userId, permissionId } },
    update: {},
    create: { userId, permissionId },
  });
}

beforeAll(async () => {
  const admin = await prisma.users.findUniqueOrThrow({
    where: { email: 'admin@gmail.com' },
  });
  const userTemplate = await prisma.users.findUniqueOrThrow({
    where: { email: 'user2@gmail.com' },
  });
  const [userRole, managerRole] = await Promise.all([
    prisma.roles.findUniqueOrThrow({ where: { code: ROLESCODES.USER } }),
    prisma.roles.findUniqueOrThrow({ where: { code: ROLESCODES.MANAGER } }),
  ]);
  const [canViewEvents, canViewUser] = await Promise.all([
    prisma.permissions.findUniqueOrThrow({
      where: { code: PERMISSIONCODES.canViewEvents },
    }),
    prisma.permissions.findUniqueOrThrow({
      where: { code: PERMISSIONCODES.canViewUser },
    }),
  ]);

  adminId = admin.id;
  canViewEventsId = canViewEvents.id;
  canViewUserId = canViewUser.id;
  userFixtureId = await createFixture(
    USER_FIXTURE,
    userRole.id,
    userTemplate.id
  );
  managerFixtureId = await createFixture(
    MANAGER_FIXTURE,
    managerRole.id,
    userTemplate.id
  );

  // Estado inicial determinista: ningún fixture arranca con permisos.
  await prisma.userPermits.deleteMany({
    where: { userId: { in: [userFixtureId, managerFixtureId] } },
  });
});

afterAll(async () => {
  await prisma.userPermits.deleteMany({
    where: { userId: { in: [userFixtureId, managerFixtureId] } },
  });
  await prisma.users.deleteMany({
    where: { id: { in: [userFixtureId, managerFixtureId] } },
  });
  await prisma.$disconnect();
});

describe('security-functional: 401 vs 403', () => {
  it.each(['/api/v1/users', '/api/v1/events'])(
    'sin credencial, GET %s responde 401 (no 403)',
    async (path) => {
      const response = await request(app).get(path);
      expect(response.status).toBe(401);
    }
  );

  it('con sesión válida pero sin rol/permiso, GET /api/v1/users responde 403', async () => {
    const response = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${tokenFor(userFixtureId)}`);
    expect(response.status).toBe(403);
  });
});

describe('security-functional: matriz rol × endpoint', () => {
  it('ADMIN accede a /users y /events (bypass de rol, 200)', async () => {
    const users = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${tokenFor(adminId)}`);
    const events = await request(app)
      .get('/api/v1/events')
      .set('Authorization', `Bearer ${tokenFor(adminId)}`);

    expect(users.status).toBe(200);
    expect(events.status).toBe(200);
  });

  it('USER con canViewEvents accede a /events (200) y sin el permiso recibe 403', async () => {
    const denied = await request(app)
      .get('/api/v1/events')
      .set('Authorization', `Bearer ${tokenFor(userFixtureId)}`);
    expect(denied.status).toBe(403);

    await grant(userFixtureId, canViewEventsId);
    const allowed = await request(app)
      .get('/api/v1/events')
      .set('Authorization', `Bearer ${tokenFor(userFixtureId)}`);
    expect(allowed.status).toBe(200);
  });

  it('USER no accede a /users aunque tenga canViewUser (rol no permitido → 403)', async () => {
    await grant(userFixtureId, canViewUserId);
    const response = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${tokenFor(userFixtureId)}`);
    expect(response.status).toBe(403);
  });

  it('MANAGER con canViewUser accede a /users (200) y sin el permiso recibe 403', async () => {
    const denied = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${tokenFor(managerFixtureId)}`);
    expect(denied.status).toBe(403);

    await grant(managerFixtureId, canViewUserId);
    const allowed = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${tokenFor(managerFixtureId)}`);
    expect(allowed.status).toBe(200);
  });

  it('MANAGER sin canViewEvents recibe 403 en /events; con el permiso, 200', async () => {
    const denied = await request(app)
      .get('/api/v1/events')
      .set('Authorization', `Bearer ${tokenFor(managerFixtureId)}`);
    expect(denied.status).toBe(403);

    await grant(managerFixtureId, canViewEventsId);
    const allowed = await request(app)
      .get('/api/v1/events')
      .set('Authorization', `Bearer ${tokenFor(managerFixtureId)}`);
    expect(allowed.status).toBe(200);
  });
});
