import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { verifyToken } from './verifyToken.js';
import { checkRoleAuth } from './verifyRole.js';
import { ROLESCODES } from '../utils/constants/enums.js';

const adminRole = checkRoleAuth({ allowedRoles: [ROLESCODES.ADMIN] });

const safeEqual = (provided: string, expected: string): boolean => {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * Auth chain for `/admin/queues` (Bull Board).
 *
 * - `Authorization: Bearer <token>` → `verifyToken` + ADMIN role (API clients).
 * - `Authorization: Basic ...` → HTTP Basic against `BULL_BOARD_USER` /
 *   `BULL_BOARD_PASSWORD` so a browser navigation can render the dashboard
 *   (EventSource-style browser requests cannot attach a Bearer header either).
 *
 * When Basic env vars are not configured, only Bearer auth is accepted.
 */
export const adminQueuesAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<Response | void> => {
  const authHeader = req.headers.authorization || req.headers['Authorization'];
  if (typeof authHeader === 'string' && authHeader.startsWith('Basic ')) {
    const expectedUser = process.env['BULL_BOARD_USER'];
    const expectedPassword = process.env['BULL_BOARD_PASSWORD'];
    if (!expectedUser || !expectedPassword) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    const decoded = Buffer.from(authHeader.slice(6), 'base64').toString('utf8');
    const separator = decoded.indexOf(':');
    const user = separator >= 0 ? decoded.slice(0, separator) : '';
    const password = separator >= 0 ? decoded.slice(separator + 1) : '';
    if (
      !safeEqual(user, expectedUser) ||
      !safeEqual(password, expectedPassword)
    ) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    return next();
  }

  let tokenValid = false;
  await verifyToken(req, res, (error?: unknown) => {
    if (error) throw error;
    tokenValid = true;
  });
  if (!tokenValid) return;
  return adminRole(req, res, next);
};
