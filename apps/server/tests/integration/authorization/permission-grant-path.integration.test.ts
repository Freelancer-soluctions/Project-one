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
 * Smoke de autorización end-to-end de `server-fix-role-permits-authorization`
 * (tasks 3.1 y 3.2), contra la BD real de test — no mocks.
 *
 * Cadena verificada: `verifyToken` (JWT real firmado con `SECRETKEY`) →
 * `checkRoleAuthOrPermisssion` → `getUserRoleByUserId` (Prisma
 * `permits.include.permissions`) → controller. Es la cadena exacta donde el
 * defecto vivía: el middleware leía `rolePermits`, el DAO devuelve `permits`.
 *
 * Pre-fix: el USER con `canViewEvents` asignado recibía **403**
 * `Insufficient permissions for this operation`. Post-fix: **200**.
 *
 * Requiere la BD sembrada (`tests/setupGlobal.ts` corre `prisma db seed`):
 * usuarios `admin@gmail.com` (C01) y `user2@gmail.com` (C02), permiso
 * `canViewEvents`.
 */

const SECRET = process.env.SECRETKEY as string;

/** Token con el contrato exacto que exige `verifyToken` (HS256 + iss + aud). */
const tokenFor = (userId: number): string =>
  jwt.sign({ id: userId }, SECRET, {
    algorithm: 'HS256',
    expiresIn: '5m',
    issuer: 'mi-api',
    audience: 'mi-front',
  });

const USER_EMAIL = 'user2@gmail.com';
const ADMIN_EMAIL = 'admin@gmail.com';

let userWithPermitId = 0;
let adminId = 0;
let permissionId = 0;

const getUsers = async () => {
  const user = await prisma.users.findUnique({
    where: { email: USER_EMAIL },
    include: { roles: true },
  });
  const admin = await prisma.users.findUnique({
    where: { email: ADMIN_EMAIL },
    include: { roles: true },
  });
  if (!user || !admin) {
    throw new Error(
      'BD de test sin sembrar: faltan admin@gmail.com o user2@gmail.com (tests/setupGlobal.ts)'
    );
  }
  return { user, admin };
};

const grantViewEvents = async () => {
  // `upsert`: una ejecución abortada puede dejar la fila y `create` fallaría
  // con la restricción única (userId, permissionId).
  await prisma.userPermits.upsert({
    where: { userId_permissionId: { userId: userWithPermitId, permissionId } },
    update: {},
    create: { userId: userWithPermitId, permissionId },
  });
};

const permissionIdFor = async (code: string): Promise<number> => {
  const permission = await prisma.permissions.findUnique({ where: { code } });
  if (!permission) {
    throw new Error(`BD de test sin el permiso ${code} (prisma/seed.ts)`);
  }
  return permission.id;
};

const grantPermission = async (code: string) => {
  const pid = await permissionIdFor(code);
  await prisma.userPermits.upsert({
    where: {
      userId_permissionId: { userId: userWithPermitId, permissionId: pid },
    },
    update: {},
    create: { userId: userWithPermitId, permissionId: pid },
  });
};

const revokePermission = async (code: string) => {
  const pid = await permissionIdFor(code);
  await prisma.userPermits.deleteMany({
    where: { userId: userWithPermitId, permissionId: pid },
  });
};

/**
 * Revoca SOLO el permiso de este test. `user2` es compartido con otras suites
 * de integration (vacation-gaps le concede canEditPermission/…): borrar todos
 * sus `userPermits` las dejaba con 403 cuando ambas corrían en paralelo.
 */
const revokeViewEvents = async () => {
  await prisma.userPermits.deleteMany({
    where: { userId: userWithPermitId, permissionId },
  });
};

describe('permission grant path (integration, BD real) — GET /api/v1/events', () => {
  beforeAll(async () => {
    const { user, admin } = await getUsers();

    // Guardas de entorno: si el seed cambia, el test lo dice en vez de dar un
    // falso verde por un rol inesperado. `throw` (no `expect`) porque está fuera
    // de un bloque `it` (`vitest/no-standalone-expect`).
    if (user.roles.code !== ROLESCODES.USER) {
      throw new Error(
        `El usuario de test debe ser ${ROLESCODES.USER}, es ${user.roles.code}`
      );
    }
    if (admin.roles.code !== ROLESCODES.ADMIN) {
      throw new Error(
        `El admin de test debe ser ${ROLESCODES.ADMIN}, es ${admin.roles.code}`
      );
    }

    userWithPermitId = user.id;
    adminId = admin.id;

    const permission = await prisma.permissions.findUnique({
      where: { code: PERMISSIONCODES.canViewEvents },
    });
    if (!permission) {
      throw new Error(
        'BD de test sin el permiso canViewEvents (prisma/seed.ts)'
      );
    }
    permissionId = permission.id;

    await revokeViewEvents();
    await grantViewEvents();
  });

  afterAll(async () => {
    // Deja la BD como estaba: el resto de la suite reutiliza estos usuarios.
    await revokeViewEvents();
    await revokePermission(PERMISSIONCODES.canViewAttendees);
    await revokePermission(PERMISSIONCODES.canDeleteEvents);
    await revokePermission(PERMISSIONCODES.canEditEvents);
    await revokePermission(PERMISSIONCODES.canManageAttendees);
  });

  it('3.1 USER (C02) con canViewEvents asignado: accede a GET /events (pre-fix: 403)', async () => {
    const res = await request(app)
      .get('/api/v1/events')
      .set('Authorization', `Bearer ${tokenFor(userWithPermitId)}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, statusCode: 200 });
  });

  it('3.2 USER (C02) sin el permiso: sigue cerrado con 403 (fail-closed preservado)', async () => {
    await revokeViewEvents();

    const res = await request(app)
      .get('/api/v1/events')
      .set('Authorization', `Bearer ${tokenFor(userWithPermitId)}`);

    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      error: 'Insufficient permissions for this operation',
    });

    await grantViewEvents();
  });

  it('ADMIN (C01) sin filas de userPermits: accede por short-circuit (sin cambios)', async () => {
    const res = await request(app)
      .get('/api/v1/events')
      .set('Authorization', `Bearer ${tokenFor(adminId)}`);

    expect(res.status).toBe(200);
  });

  describe('real middleware chain on the new route groups (restore, iCal, attendee admin)', () => {
    const auth = () => `Bearer ${tokenFor(userWithPermitId)}`;

    it('iCal single export: 403 without canViewEvents, 404 with it', async () => {
      await revokePermission(PERMISSIONCODES.canViewEvents);
      const denied = await request(app)
        .get('/api/v1/events/99999999/ical')
        .set('Authorization', auth());
      expect(denied.status).toBe(403);

      await grantPermission(PERMISSIONCODES.canViewEvents);
      const allowed = await request(app)
        .get('/api/v1/events/99999999/ical')
        .set('Authorization', auth());
      expect(allowed.status).toBe(404);
    });

    it('iCal list export: 403 without canViewEvents, 200 with it', async () => {
      await revokePermission(PERMISSIONCODES.canViewEvents);
      const denied = await request(app)
        .get('/api/v1/events/export/ical')
        .set('Authorization', auth());
      expect(denied.status).toBe(403);

      await grantPermission(PERMISSIONCODES.canViewEvents);
      const allowed = await request(app)
        .get('/api/v1/events/export/ical')
        .set('Authorization', auth());
      expect(allowed.status).toBe(200);
    });

    it('attendee listing: 403 without canViewAttendees, 404 with it (missing event)', async () => {
      await revokePermission(PERMISSIONCODES.canViewAttendees);
      const denied = await request(app)
        .get('/api/v1/events/99999999/attendees')
        .set('Authorization', auth());
      expect(denied.status).toBe(403);

      await grantPermission(PERMISSIONCODES.canViewAttendees);
      const allowed = await request(app)
        .get('/api/v1/events/99999999/attendees')
        .set('Authorization', auth());
      expect(allowed.status).toBe(404);
    });

    it('restore POST: 403 without canDeleteEvents, 404 with it (missing event)', async () => {
      await revokePermission(PERMISSIONCODES.canDeleteEvents);
      const denied = await request(app)
        .post('/api/v1/events/99999999/restore')
        .set('Authorization', auth())
        .set('Cookie', 'csrfToken=sweep-csrf')
        .set('csrf-token', 'sweep-csrf');
      expect(denied.status).toBe(403);

      await grantPermission(PERMISSIONCODES.canDeleteEvents);
      const allowed = await request(app)
        .post('/api/v1/events/99999999/restore')
        .set('Authorization', auth())
        .set('Cookie', 'csrfToken=sweep-csrf')
        .set('csrf-token', 'sweep-csrf');
      expect(allowed.status).toBe(404);
    });

    it('legacy restore via PATCH { deletedAt: null } requires canDeleteEvents (not just canEditEvents)', async () => {
      await grantPermission(PERMISSIONCODES.canEditEvents);
      await revokePermission(PERMISSIONCODES.canDeleteEvents);
      const denied = await request(app)
        .patch('/api/v1/events/99999999')
        .set('Authorization', auth())
        .set('Cookie', 'csrfToken=sweep-csrf')
        .set('csrf-token', 'sweep-csrf')
        .send({ deletedAt: null });
      expect(denied.status).toBe(403);
      expect(denied.body.error).toBe(
        'Insufficient permissions for this operation'
      );

      await grantPermission(PERMISSIONCODES.canDeleteEvents);
      const allowed = await request(app)
        .patch('/api/v1/events/99999999')
        .set('Authorization', auth())
        .set('Cookie', 'csrfToken=sweep-csrf')
        .set('csrf-token', 'sweep-csrf')
        .send({ deletedAt: null });
      expect(allowed.status).toBe(404);
    });
  });
});
