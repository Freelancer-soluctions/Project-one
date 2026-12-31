import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../../../src/config/db.js';

/**
 * Shared `middleware/index.js` mock for RSVP integration tests.
 *
 * Mirrors the real auth/RBAC contract:
 * - `adminToken` → userId 1, role C01 (ADMIN, bypasses permission checks)
 * - `userToken` → userId 2, role C02 (USER, self-service RSVP permits only)
 * - requests without a known token → 401
 * Validation middleware is passthrough (bodies/queries are already valid in
 * the tests); `errorHandler` maps ClientError.statusCode to a JSON response.
 *
 * Auth is resolved from the Authorization header, so when `tokens` come from
 * `vi.hoisted(...)` the factory can safely close over them.
 */
export const buildRsvpMiddlewareMock = (tokens: {
  adminToken: string;
  userToken: string;
}) => {
  const ROLESCODES = { ADMIN: 'C01', USER: 'C02', MANAGER: 'C03' };

  const mockUsers = {
    1: {
      roles: { code: 'C01' },
      permits: [
        { permissions: { code: 'canRegisterForEvent' } },
        { permissions: { code: 'canCancelRegistration' } },
        { permissions: { code: 'canViewAttendees' } },
        { permissions: { code: 'canManageAttendees' } },
        { permissions: { code: 'canDeleteEvents' } },
      ],
    },
    2: {
      roles: { code: 'C02' },
      permits: [
        { permissions: { code: 'canRegisterForEvent' } },
        { permissions: { code: 'canCancelRegistration' } },
        { permissions: { code: 'canViewEvents' } },
      ],
    },
  };

  const passthroughFactory =
    (schema: unknown) =>
    (req: Request, res: Response, next: NextFunction): Response | void => {
      void schema;
      return next();
    };
  const passthroughMiddleware = (
    req: Request,
    res: Response,
    next: NextFunction
  ) => next();
  const passthroughParamFactory =
    (paramName: string) =>
    (req: Request, res: Response, next: NextFunction): Response | void => {
      void paramName;
      return next();
    };
  const passthroughLoggerFactory =
    (logger: unknown) =>
    (req: Request, res: Response, next: NextFunction): Response | void => {
      void logger;
      return next();
    };
  const queryParamsMiddleware =
    (schema: unknown) =>
    (req: Request, res: Response, next: NextFunction): Response | void => {
      void schema;
      (req as unknown as Record<string, unknown>)['safeQuery'] = req.query;
      return next();
    };

  return {
    verifyToken: (
      req: Request,
      res: Response,
      next: NextFunction
    ): Response | void => {
      const authHeader = req.headers.authorization || req.headers.Authorization;
      if (authHeader === `Bearer ${tokens.adminToken}`) {
        req.userId = 1;
        req.userRole = 'C01';
        req.user = { id: 1, role: 'ADMIN' };
      } else if (authHeader === `Bearer ${tokens.userToken}`) {
        req.userId = 2;
        req.userRole = 'C02';
        req.user = { id: 2, role: 'USER' };
      } else {
        return res.status(401).json({ message: 'Unauthorized' });
      }
      next();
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
      },

    checkRoleAuth:
      ({ allowedRoles = [] }: { allowedRoles?: string[] }) =>
      (req: Request, res: Response, next: NextFunction): Response | void => {
        const user = mockUsers[req.userId as keyof typeof mockUsers];
        if (!user || !user.roles?.code) {
          return res.status(403).json({ error: 'Could not verify user role' });
        }
        const role = user.roles.code;
        if (role === ROLESCODES.ADMIN) return next();
        if (allowedRoles.length > 0 && !allowedRoles.includes(role)) {
          return res
            .status(403)
            .json({ error: 'Role not authorized for this action' });
        }
        next();
      },

    validateQueryParams: queryParamsMiddleware,
    validateSchema: passthroughFactory,
    validatePathParam: passthroughMiddleware,
    validateNumericPathParam: passthroughParamFactory,
    errorHandler: (
      err: { statusCode?: number; status?: number; message?: string },
      _req: Request,
      res: Response,
      next: NextFunction
    ): Response | void => {
      if (res.headersSent) return next(err);
      const status = err?.statusCode ?? err?.status ?? 500;
      return res.status(status).json({
        success: false,
        statusCode: status,
        message: err?.message ?? 'Internal server error',
      });
    },
    limiter: passthroughMiddleware,
    loginLimiter: passthroughMiddleware,
    loginLimiterEnhanced: passthroughMiddleware,
    refreshTokenLimiter: passthroughMiddleware,
    changePasswordLimiter: passthroughMiddleware,
    forgotPasswordLimiter: passthroughMiddleware,
    rateLimit: passthroughMiddleware,
    cspReportHandler: passthroughLoggerFactory,
  };
};

/** Mocked CSRF middleware (passthrough) shared by RSVP integration files. */
export const buildCsrfMock = () => ({
  verifyCsrf: (req: Request, res: Response, next: NextFunction) => next(),
  verifyCsrfOld: (req: Request, res: Response, next: NextFunction) => next(),
  csrfConditional: (req: Request, res: Response, next: NextFunction) => next(),
});

/** Mocked prisma-query decrypt passthrough. */
export const buildDecryptMock = () => ({
  decryptResults: (data: unknown) => data,
});

/** Event creation helper with future date; tracks created ids for cleanup. */
export const createRsvpEvent = async (
  createdIds: number[],
  overrides: Record<string, unknown> = {}
) => {
  const event = await prisma.events.create({
    data: {
      title: 'RSVP Integration Event',
      description: 'Integration test event',
      speaker: 'Tester',
      startTime: new Date('1970-01-01T10:00:00.000Z'),
      endTime: new Date('1970-01-01T11:00:00.000Z'),
      eventDate: new Date('2099-06-15T00:00:00.000Z'),
      modality: 'IN_PERSON',
      location: 'Room A',
      createdBy: 1,
      createdOn: new Date(),
      eventTypeId: 1,
      capacity: 10,
      attendeeCount: 0,
      ...overrides,
    },
  });
  createdIds.push(event.id);
  return event;
};

/** Removes events created by a test (logs → attendees → event, FK-safe). */
export const cleanupRsvpEvents = async (createdIds: number[]) => {
  for (const id of createdIds.splice(0)) {
    await prisma.registration_log.deleteMany({ where: { eventId: id } });
    await prisma.attendees.deleteMany({ where: { eventId: id } });
    await prisma.events.delete({ where: { id } });
  }
};
