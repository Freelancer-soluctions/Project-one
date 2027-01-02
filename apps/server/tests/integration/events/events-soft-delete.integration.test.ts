import type { NextFunction, Request, Response } from 'express';
import { describe, it, expect, vi, beforeAll } from 'vitest';

// Mock encryption - AES_GCM_KEY is provided in .env.test for CI
vi.mock('../../../src/utils/prisma/prisma-query.js', () => ({
  decryptResults: (data: unknown) => data,
}));

// Hoisted constants for use in mocks
const { adminToken, userToken } = vi.hoisted(() => ({
  adminToken: 'mock-admin-token',
  userToken: 'mock-user-token',
}));

// Mock middleware/index.js - this is what routes import from
// Provide mocked auth/role middleware and passthrough validation middleware
vi.mock('../../../src/middleware/index.js', () => {
  const ROLESCODES = { ADMIN: 'C01', USER: 'C02', MANAGER: 'C03' };

  const mockUsers = {
    1: {
      roles: { code: 'C01' },
      permits: [
        { permissions: { code: 'canDeleteEvents' } },
        { permissions: { code: 'canEditEvents' } },
        { permissions: { code: 'canViewEvents' } },
      ],
    },
    2: {
      roles: { code: 'C02' },
      permits: [{ permissions: { code: 'canViewEvents' } }],
    },
  };

  // Passthrough validation middleware factories - return middleware that calls next()
  const passthroughFactory =
    (schema: unknown) =>
    (req: Request, res: Response, next: NextFunction): Response | void => {
      void schema; // schema intentionally ignored - passthrough mock
      return next();
    };
  const passthroughMiddleware = (
    req: Request,
    res: Response,
    next: NextFunction
  ) => next();
  const passthroughFactoryWithParam =
    (paramName: string) =>
    (req: Request, res: Response, next: NextFunction): Response | void => {
      void paramName; // paramName intentionally ignored - passthrough mock
      return next();
    };
  const passthroughFactoryWithLogger =
    (logger: unknown) =>
    (req: Request, res: Response, next: NextFunction): Response | void => {
      void logger; // logger intentionally ignored - passthrough mock
      return next();
    };

  return {
    // Auth middleware
    verifyToken: (
      req: Request,
      res: Response,
      next: NextFunction
    ): Response | void => {
      const authHeader = req.headers.authorization || req.headers.Authorization;
      if (authHeader === `Bearer ${adminToken}`) {
        req.userId = 1;
        req.userRole = 'C01'; // ROLESCODES.ADMIN — contrato real tras server-ts-latent-defects fix 1
        req.user = { id: 1, role: 'ADMIN' };
      } else if (authHeader === `Bearer ${userToken}`) {
        req.userId = 2;
        req.userRole = 'C02'; // ROLESCODES.USER
        req.user = { id: 2, role: 'USER' };
      } else {
        return res.status(401).json({ message: 'Unauthorized' });
      }
      next();
    },

    // Role middleware factories
    checkRoleAuth:
      ({ allowedRoles = [] }: { allowedRoles?: string[] }) =>
      (req: Request, res: Response, next: NextFunction): Response | void => {
        try {
          const user = mockUsers[req.userId as keyof typeof mockUsers];
          if (!user || !user?.roles?.code) {
            return res.status(403).json({ error: 'Could not verify role' });
          }
          const userRole = user!.roles!.code;
          if (!allowedRoles.includes(userRole)) {
            return res
              .status(403)
              .json({ error: 'You do not have sufficient permissions' });
          }
          next();
        } catch {
          res.status(500).json({ error: 'Error in permission verification' });
        }
      },

    checkRoleAuthOrPermisssion:
      ({
        allowedRoles = [],
        permissions = [],
      }: {
        allowedRoles?: string[];
        permissions?: string[];
      }) =>
      (req: Request, res: Response, next: NextFunction): Response | void => {
        try {
          const user = mockUsers[req.userId as keyof typeof mockUsers];
          if (!user || !user.roles?.code) {
            return res
              .status(403)
              .json({ error: 'Could not verify user role or permissions' });
          }
          const userRoleCode = user.roles.code;
          if (userRoleCode === ROLESCODES.ADMIN) {
            return next();
          }
          if (allowedRoles.length > 0 && !allowedRoles.includes(userRoleCode)) {
            return res
              .status(403)
              .json({ error: 'Role not authorized for this action' });
          }
          if (permissions.length === 0) {
            return next();
          }
          const rolePermissions =
            user.permits?.map(
              (rp: { permissions: { code: string } }) => rp.permissions.code
            ) || [];
          const hasSomePermission = permissions.some((p) =>
            rolePermissions.includes(p)
          );
          if (!hasSomePermission) {
            return res
              .status(403)
              .json({ error: 'Insufficient permissions for this operation' });
          }
          next();
        } catch (error) {
          console.error('Middleware auth error:', error);
          return res
            .status(500)
            .json({ error: 'Internal error in permission verification' });
        }
      },

    // Validation middleware - passthrough factories for tests
    validateQueryParams: passthroughFactory,
    validateSchema: passthroughFactory,
    validatePathParam: passthroughMiddleware,
    validateNumericPathParam: passthroughFactoryWithParam,

    // Other middleware - passthrough
    errorHandler: passthroughMiddleware,
    limiter: passthroughMiddleware,
    loginLimiter: passthroughMiddleware,
    loginLimiterEnhanced: passthroughMiddleware,
    refreshTokenLimiter: passthroughMiddleware,
    changePasswordLimiter: passthroughMiddleware,
    forgotPasswordLimiter: passthroughMiddleware,
    rateLimit: passthroughMiddleware,
    cspReportHandler: passthroughFactoryWithLogger,
  };
});

// Mock CSRF verification for non-GET requests (DELETE, PATCH)
vi.mock('../../../src/middleware/verifyCsrf.js', () => ({
  verifyCsrf: (req: Request, res: Response, next: NextFunction) => next(),
  verifyCsrfOld: (req: Request, res: Response, next: NextFunction) => next(),
  csrfConditional: (req: Request, res: Response, next: NextFunction) => next(),
}));

import request from 'supertest';
import app from '../../../src/app.js';
import { prisma } from '../../../src/config/db.js';

describe('Events Soft Delete – Integration', () => {
  // Ensure event 1 exists and is active before tests (idempotent; creates if absent, restores if soft-deleted)
  beforeAll(async () => {
    await prisma.events.upsert({
      where: { id: 1 },
      create: {
        id: 1,
        title: 'Soft Delete Test Event',
        description: 'Row ensured by soft-delete test setup',
        speaker: 'Test Speaker',
        startTime: new Date('1970-01-01T09:00:00.000Z'),
        endTime: new Date('1970-01-01T17:00:00.000Z'),
        eventDate: new Date('2024-06-15T00:00:00.000Z'),
        modality: 'IN_PERSON',
        location: 'Test Location',
        createdBy: 1,
        createdOn: new Date(),
        eventTypeId: 1,
      },
      update: { deletedAt: null, deletedBy: null },
    });
  });

  // 9.11 DELETE returns 200 and soft-deletes event
  it('DELETE /events/:id returns 200 and soft-deletes event', async () => {
    const res = await request(app)
      .delete('/api/v1/events/1')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveProperty('id', 1);
  });

  // 9.12 DELETE returns 409 Conflict for already-deleted event
  it('DELETE /events/:id returns 409 Conflict for already-deleted event', async () => {
    // Pre-soft-delete event 1
    await request(app)
      .delete('/api/v1/events/1')
      .set('Authorization', `Bearer ${adminToken}`);

    const res = await request(app)
      .delete('/api/v1/events/1')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(409);
    expect(res.body.message).toBe('Event already deleted');
  });

  // 9.13 DELETE returns 404 for non-existent event
  it('DELETE /events/:id returns 404 for non-existent event', async () => {
    const res = await request(app)
      .delete('/api/v1/events/999')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Event not found');
  });

  // 9.14 GET excludes soft-deleted events by default
  it('GET /events excludes soft-deleted events by default', async () => {
    // Soft-delete event 1
    await request(app)
      .delete('/api/v1/events/1')
      .set('Authorization', `Bearer ${adminToken}`);

    const res = await request(app)
      .get('/api/v1/events')
      .set('Authorization', `Bearer ${adminToken}`);

    const event1 = res.body.data.data.find((e: { id: number }) => e.id === 1);
    expect(event1).toBeUndefined();
  });

  // 9.15 GET with ?showDeleted=true as ADMIN includes soft-deleted events
  it('GET /events?showDeleted=true as ADMIN includes soft-deleted events', async () => {
    await request(app)
      .delete('/api/v1/events/1')
      .set('Authorization', `Bearer ${adminToken}`);

    const res = await request(app)
      .get('/api/v1/events?showDeleted=true')
      .set('Authorization', `Bearer ${adminToken}`);

    const event1 = res.body.data.data.find((e: { id: number }) => e.id === 1);
    expect(event1).toBeDefined();
    expect(event1.deletedAt).not.toBeNull();
  });

  // 9.16 Pagination total includes deleted events when showDeleted=true
  it('GET /events?showDeleted=true pagination total includes deleted events', async () => {
    await request(app)
      .delete('/api/v1/events/1')
      .set('Authorization', `Bearer ${adminToken}`);

    const res = await request(app)
      .get('/api/v1/events?showDeleted=true')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.body.data.total).toBeGreaterThan(0);
  });

  // 9.17 GET with ?showDeleted=true as non-ADMIN returns 403
  it('GET /events?showDeleted=true as non-ADMIN returns 403', async () => {
    const res = await request(app)
      .get('/api/v1/events?showDeleted=true')
      .set('Authorization', `Bearer ${userToken}`);

    expect(res.status).toBe(403);
    expect(res.body.message).toContain('Access denied');
  });

  // 9.18 PATCH with deletedAt: null restores a soft-deleted event
  it('PATCH /events/:id with deletedAt: null restores a soft-deleted event', async () => {
    await request(app)
      .delete('/api/v1/events/1')
      .set('Authorization', `Bearer ${adminToken}`);

    const res = await request(app)
      .patch('/api/v1/events/1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ deletedAt: null });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe('Item updated successfully');
  });

  // 9.19 PATCH with deletedAt: null on an already-active event is rejected (404)
  it('PATCH /events/:id with deletedAt: null on active event returns 404', async () => {
    const res = await request(app)
      .patch('/api/v1/events/1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ deletedAt: null });

    expect(res.status).toBe(404);
  });

  // 9.20 Combined restore + field update
  it('PATCH /events/:id with { deletedAt: null, title: "Restored Title" } restores AND updates', async () => {
    await request(app)
      .delete('/api/v1/events/1')
      .set('Authorization', `Bearer ${adminToken}`);

    const res = await request(app)
      .patch('/api/v1/events/1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ deletedAt: null, title: 'Restored Title' });

    expect(res.status).toBe(200);
  });

  // 9.21 USER role cannot restore (returns 403)
  it('USER role cannot restore (returns 403)', async () => {
    await request(app)
      .delete('/api/v1/events/1')
      .set('Authorization', `Bearer ${adminToken}`);

    const res = await request(app)
      .patch('/api/v1/events/1')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ deletedAt: null });

    expect(res.status).toBe(403);
  });
});
